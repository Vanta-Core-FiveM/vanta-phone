-- vanta-phone client: opening and closing the phone and tablet, the bridge between the page and the
-- server, and the live data the devices show (game time, weather, position).

Core = exports['vanta-core']:GetCoreObject()
RegisterNetEvent('Vanta:Client:UpdateObject', function() Core = exports['vanta-core']:GetCoreObject() end)

local open = { phone = false, tablet = false }
local deviceProp = nil
local registeredApps = {}
local pageReady = false

local ANIMS = {
    phone = { dict = 'cellphone@', clip = 'cellphone_text_read_base', model = `prop_npc_phone_02`, offset = { 0.0, 0.0, 0.0, 0.0, 0.0, 0.0 } },
    tablet = { dict = 'amb@code_human_in_car_mp_actions@tablet@low@base', clip = 'base', model = `hei_prop_dlc_tablet`, offset = { 0.0, -0.03, 0.0, 20.0, -90.0, 0.0 } },
}

local function anyOpen() return open.phone or open.tablet end

local function loadAnim(dict)
    RequestAnimDict(dict)
    local timeout = GetGameTimer() + 3000
    while not HasAnimDictLoaded(dict) and GetGameTimer() < timeout do Wait(10) end
    return HasAnimDictLoaded(dict)
end

local function loadModel(model)
    RequestModel(model)
    local timeout = GetGameTimer() + 3000
    while not HasModelLoaded(model) and GetGameTimer() < timeout do Wait(10) end
    return HasModelLoaded(model)
end

local function clearProp()
    if deviceProp then
        DeleteEntity(deviceProp)
        deviceProp = nil
    end
end

local function holdDevice(device)
    local a = ANIMS[device]
    local ped = PlayerPedId()
    if loadAnim(a.dict) then
        TaskPlayAnim(ped, a.dict, a.clip, 8.0, -8.0, -1, 49, 0, false, false, false)
    end
    clearProp()
    if loadModel(a.model) then
        local o = a.offset
        deviceProp = CreateObject(a.model, 0.0, 0.0, 0.0, true, true, false)
        AttachEntityToEntity(deviceProp, ped, GetPedBoneIndex(ped, 28422), o[1], o[2], o[3], o[4], o[5], o[6], true, true, false, true, 1, true)
        SetModelAsNoLongerNeeded(a.model)
    end
end

local function putAway(device)
    local a = ANIMS[device]
    StopAnimTask(PlayerPedId(), a.dict, a.clip, 1.0)
    clearProp()
end

local function close(device)
    if not open[device] then return end
    open[device] = false
    SendNUIMessage({ action = device == 'phone' and 'closePhone' or 'closeTablet' })
    putAway(device)
    if not anyOpen() then SetNuiFocus(false, false) end
end

-- Live data for the status bar, clock, weather and map while a device is open
local WEATHER = {
    [`CLEAR`] = 'Clear', [`EXTRASUNNY`] = 'Sunny', [`CLOUDS`] = 'Cloudy', [`OVERCAST`] = 'Overcast', [`RAIN`] = 'Rain',
    [`CLEARING`] = 'Clearing', [`THUNDER`] = 'Thunderstorm', [`SMOG`] = 'Smog', [`FOGGY`] = 'Foggy', [`XMAS`] = 'Snow',
    [`SNOW`] = 'Snow', [`SNOWLIGHT`] = 'Light snow', [`BLIZZARD`] = 'Blizzard', [`HALLOWEEN`] = 'Spooky', [`NEUTRAL`] = 'Mild',
}

-- The temperature from vanta-weathersync, if it's running: now, the
-- next 8 hours, and the day's high (15:00) and low (03:00). Without one, the page makes up its own.
local function syncedTemperature(hour)
    if GetResourceState('vanta-weathersync') ~= 'started' then return nil end
    local ok, now = pcall(function() return exports['vanta-weathersync']:getTemperature() end)
    if not ok or not now then return nil end
    local at = function(h) return exports['vanta-weathersync']:getTemperatureAt(h % 24) end
    local hourly = {}
    for i = 0, 7 do hourly[#hourly + 1] = at(hour + i) end
    return { now = now, unit = exports['vanta-weathersync']:getTemperatureUnit(), hourly = hourly, high = at(15), low = at(3) }
end

local function liveLoop()
    CreateThread(function()
        while anyOpen() do
            local ped = PlayerPedId()
            local coords = GetEntityCoords(ped)
            SendNUIMessage({
                action = 'updatePlayerPos',
                data = { x = coords.x, y = coords.y, z = coords.z, heading = GetEntityHeading(ped) },
            })
            SendNUIMessage({
                action = 'world',
                data = {
                    hour = GetClockHours(),
                    minute = GetClockMinutes(),
                    gameTime = Config.UseGameTime,
                    weather = WEATHER[GetPrevWeatherTypeHashName()] or 'Clear',
                    temperature = syncedTemperature(GetClockHours()),
                    street = GetStreetNameFromHashKey(GetStreetNameAtCoord(coords.x, coords.y, coords.z)),
                    zone = GetLabelText(GetNameOfZone(coords.x, coords.y, coords.z)),
                },
            })
            Wait(1000)
        end
    end)
end

-- Closes the device if the player can't use it any more (dead, cuffed, item gone)
local function guardLoop()
    CreateThread(function()
        while anyOpen() do
            Wait(1500)
            local meta = Core.Functions.GetPlayerData().metadata or {}
            if meta.isdead or meta.inlaststand or meta.ishandcuffed then
                close('phone')
                close('tablet')
            end
        end
    end)
end

local function openDevice(device)
    if open[device] or not pageReady then return end
    if not Core.Functions.TriggerCallback('vanta-phone:canOpen', device) then return end
    if anyOpen() then close(device == 'phone' and 'tablet' or 'phone') end
    open[device] = true
    SetNuiFocus(true, true)
    SendNUIMessage({ action = device == 'phone' and 'openPhone' or 'openTablet', data = {
        sourceId = GetPlayerServerId(PlayerId()),
        closeKey = device == 'phone' and Config.Phone.Key or nil, -- the page closes on this key (and Escape)
    } })
    holdDevice(device)
    liveLoop()
    guardLoop()
end

local function toggle(device)
    if open[device] then
        close(device)
    else
        CreateThread(function() openDevice(device) end) -- openDevice waits for the server
    end
end

RegisterNetEvent('vanta-phone:client:toggle', toggle)

RegisterCommand('vantaphone', function() toggle('phone') end, false)
RegisterKeyMapping('vantaphone', 'Open phone', 'keyboard', Config.Phone.Key)

-- ── Page bridge ────────────────────────────────────────────────────────────

-- Server calls the page may make (each one checks the character and device again on the server)
local RPC = {
    kvLoad = true, kvSave = true, me = true,
    messagesLoad = true, messagesSend = true, messagesRead = true,
    contactShare = true,
    callStart = true, callAnswer = true, callHangup = true, callsLoad = true,
    bankLoad = true, bankTransfer = true, bankFull = true, bankAction = true,
    garageLoad = true, garageLocate = true, garageCallMechanic = true,
    jobsLoad = true, jobsDuty = true, jobsTake = true,
    socialFeed = true, socialPost = true, socialLike = true, socialComment = true, socialDelete = true,
    instapicProfile = true, instapicAvatar = true,
    cameraStatus = true, cameraShoot = true,
}

RegisterNUICallback('rpc', function(data, cb)
    local name = type(data) == 'table' and data.name
    if not RPC[name] then return cb(nil) end
    if name == 'cameraShoot' then
        -- hide the phone for the shot, then bring it back
        SendNUIMessage({ action = 'hideForPhoto' })
        Wait(150)
        local result = Core.Functions.TriggerCallback('vanta-phone:cameraShoot', data.args or {})
        SendNUIMessage({ action = 'showAfterPhoto' })
        return cb(result)
    end
    cb(Core.Functions.TriggerCallback('vanta-phone:' .. name, data.args or {}))
end)

RegisterNUICallback('close', function(data, cb)
    local device = type(data) == 'table' and data.device
    if device == 'phone' or device == 'tablet' then close(device) else close('phone') close('tablet') end
    cb('ok')
end)

RegisterNUICallback('uiReady', function(_, cb)
    pageReady = true
    local apps = {}
    for _, app in pairs(registeredApps) do apps[#apps + 1] = app end
    SendNUIMessage({ action = 'registerApps', data = { apps = apps } })
    cb({ loggedIn = LocalPlayer.state.isLoggedIn == true })
end)

RegisterNUICallback('setWaypoint', function(data, cb)
    local x, y = tonumber(data and data.x), tonumber(data and data.y)
    if x and y then
        SetNewWaypoint(x, y)
        Core.Functions.Notify('GPS set', 'success')
    end
    cb('ok')
end)

-- ── Server → page ──────────────────────────────────────────────────────────

RegisterNetEvent('vanta-phone:client:text', function(message, senderName)
    SendNUIMessage({ action = 'text', data = { message = message, name = senderName } })
    if not open.phone then
        PlaySoundFrontend(-1, 'Text_Arrive_Tone', 'Phone_SoundSet_Default', true)
        Core.Functions.Notify(('New message from %s'):format(senderName or message.from), 'primary', 4000)
    end
end)

-- The ringtone and ring-back tone are played by the page (html/js/vanta-apps.js), which starts and stops
-- them with the call. (The game's looping ring sound couldn't be stopped once started.)
RegisterNetEvent('vanta-phone:client:incomingCall', function(call)
    SendNUIMessage({ action = 'incomingCall', data = call })
    if not open.phone then
        Core.Functions.Notify(('Incoming call from %s. Open your phone to answer'):format(call.number), 'primary', 8000)
    end
end)

RegisterNetEvent('vanta-phone:client:callStarted', function(id)
    SendNUIMessage({ action = 'callStarted', data = { id = id } })
end)

RegisterNetEvent('vanta-phone:client:callEnded', function(id, status)
    SendNUIMessage({ action = 'callEnded', data = { id = id, status = status } })
end)

RegisterNetEvent('vanta-phone:client:contactOffer', function(offer)
    SendNUIMessage({ action = 'contactOffer', data = offer })
    if not open.phone then
        Core.Functions.Notify(('%s wants to share their number. Open Contacts on your phone to save it'):format(offer.name), 'primary', 8000)
    end
end)

RegisterNetEvent('vanta-phone:client:newPost', function(app, post, announce)
    SendNUIMessage({ action = 'newPost', data = { app = app, post = post, announce = announce } })
end)

RegisterNetEvent('vanta-phone:client:notify', function(data)
    SendNUIMessage({ action = 'sendNotification', data = data })
    if not anyOpen() and type(data) == 'table' then
        Core.Functions.Notify(('%s: %s'):format(data.title or 'Phone', data.message or ''), 'primary', 5000)
    end
end)

-- A new character means new phone data: the page reloads and loads that character's
RegisterNetEvent('Vanta:Client:OnPlayerLoaded', function()
    pageReady = false
    SendNUIMessage({ action = 'reload' })
end)

RegisterNetEvent('Vanta:Client:OnPlayerUnload', function()
    close('phone')
    close('tablet')
end)

-- ── Exports for other resources ────────────────────────────────────────────

exports('RegisterApp', function(app)
    if type(app) ~= 'table' or not app.id then
        print('^1[vanta-phone]^7 RegisterApp needs a table with an id')
        return false
    end
    registeredApps[app.id] = {
        id = app.id,
        label = app.label or app.id,
        icon = app.icon,
        image = app.image or app.icon,
        glyph = app.glyph,
        tint = app.tint,
        color = app.color or 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        ui = app.ui,
        edge = app.edge == true,
    }
    SendNUIMessage({ action = 'registerApp', data = registeredApps[app.id] })
    return true
end)

exports('UnregisterApp', function(id)
    if not id or not registeredApps[id] then return false end
    registeredApps[id] = nil
    SendNUIMessage({ action = 'unregisterApp', data = { id = id } })
    return true
end)

exports('OpenTablet', function() CreateThread(function() openDevice('tablet') end) end)
exports('CloseTablet', function() close('tablet') end)
exports('OpenPhone', function() CreateThread(function() openDevice('phone') end) end)
exports('ClosePhone', function() close('phone') end)
exports('IsOpen', anyOpen)
exports('IsTabletOpen', function() return open.tablet end)
exports('IsPhoneOpen', function() return open.phone end)
exports('SendNotification', function(title, message, color)
    SendNUIMessage({ action = 'sendNotification', data = { title = title, message = message, color = color } })
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then return end
    clearProp()
    if anyOpen() then SetNuiFocus(false, false) end
end)
