-- Phone calls. The server runs every call: ringing, answer, hang-up, and the voice channel (pma-voice's
-- call channels, set from the server so a client can't listen in on someone else's call).

local calls = {}  -- [id] = { id, caller, callee, callerNumber, calleeNumber, state, answeredAt }
local inCall = {} -- [src] = call id
local nextId = 0

local function voice(src, channel)
    if GetResourceState('pma-voice') == 'started' then
        exports['pma-voice']:setPlayerCall(src, channel)
    end
end

local function logCall(call, status)
    local duration = call.answeredAt and math.floor((GetGameTimer() - call.answeredAt) / 1000) or 0
    MySQL.insert('INSERT INTO phone_calls (caller, callee, status, duration) VALUES (?, ?, ?, ?)',
        { call.callerNumber, call.calleeNumber, status, duration })
end

local function endCall(id, status)
    local call = calls[id]
    if not call then return end
    calls[id] = nil
    for _, src in ipairs({ call.caller, call.callee }) do
        if src and inCall[src] == id then
            inCall[src] = nil
            voice(src, 0)
            TriggerClientEvent('vanta-phone:client:callEnded', src, id, status)
        end
    end
    logCall(call, status)
end

Phone.Callback('callStart', function(src, Player, data)
    local from = Phone.Number(Player)
    local to = Phone.CleanNumber(data.number)
    if from == '' or to == '' or to == from then return { error = 'invalid' } end
    if inCall[src] then return { error = 'busy' } end
    if not Phone.RateLimit(src, 'call', 2) then return { error = 'slow' } end

    local target = Phone.PlayerByNumber(to)
    local targetSrc = target and target.PlayerData.source
    if not targetSrc or not Phone.CanUse(targetSrc) then
        MySQL.insert('INSERT INTO phone_calls (caller, callee, status) VALUES (?, ?, ?)', { from, to, 'unavailable' })
        return { error = 'unavailable' }
    end
    if inCall[targetSrc] then
        MySQL.insert('INSERT INTO phone_calls (caller, callee, status) VALUES (?, ?, ?)', { from, to, 'busy' })
        return { error = 'busy_other' }
    end

    nextId += 1
    local id = nextId
    calls[id] = { id = id, caller = src, callee = targetSrc, callerNumber = from, calleeNumber = to, state = 'ringing' }
    inCall[src], inCall[targetSrc] = id, id
    TriggerClientEvent('vanta-phone:client:incomingCall', targetSrc, { id = id, number = from, name = Phone.Name(Player) })

    SetTimeout(Config.Calls.RingSeconds * 1000, function()
        if calls[id] and calls[id].state == 'ringing' then endCall(id, 'missed') end
    end)
    return { id = id, number = to }
end)

Phone.Callback('callAnswer', function(src, _, data)
    local call = calls[tonumber(data.id) or -1]
    if not call or call.callee ~= src or call.state ~= 'ringing' then return false end
    call.state = 'active'
    call.answeredAt = GetGameTimer()
    -- pma-voice call channels are numbers; keep them clear of radio frequencies
    local channel = 10000 + call.id
    voice(call.caller, channel)
    voice(call.callee, channel)
    TriggerClientEvent('vanta-phone:client:callStarted', call.caller, call.id)
    TriggerClientEvent('vanta-phone:client:callStarted', call.callee, call.id)
    return true
end)

Phone.Callback('callHangup', function(src, _, data)
    local id = tonumber(data.id) or inCall[src]
    local call = calls[id or -1]
    if not call or (call.caller ~= src and call.callee ~= src) then return false end
    local status
    if call.state == 'active' then
        status = 'answered'
    elseif call.callee == src then
        status = 'declined'
    else
        status = 'missed'
    end
    endCall(call.id, status)
    return true
end)

Phone.Callback('callsLoad', function(_, Player)
    local number = Phone.Number(Player)
    local rows = MySQL.query.await([[
        SELECT caller, callee, status, duration, UNIX_TIMESTAMP(created_at) * 1000 AS at
        FROM phone_calls WHERE caller = ? OR callee = ? ORDER BY id DESC LIMIT 50
    ]], { number, number }) or {}
    local list = {}
    for _, r in ipairs(rows) do
        local outgoing = r.caller == number
        list[#list + 1] = {
            number = outgoing and r.callee or r.caller,
            direction = outgoing and 'out' or 'in',
            status = r.status,
            duration = r.duration,
            at = r.at,
        }
    end
    return list
end)

-- Losing the phone (dropped, taken, dead) or leaving ends the call
AddEventHandler('playerDropped', function()
    local id = inCall[source]
    if id then endCall(id, 'answered') end
end)

CreateThread(function()
    while true do
        Wait(2000)
        for src, id in pairs(inCall) do
            if not Phone.CanUse(src) then endCall(id, calls[id] and calls[id].state == 'active' and 'answered' or 'missed') end
        end
    end
end)

exports('IsInCall', function(src) return inCall[src] ~= nil end)
exports('EndCall', function(src)
    local id = inCall[src]
    if id then endCall(id, 'answered') end
end)
