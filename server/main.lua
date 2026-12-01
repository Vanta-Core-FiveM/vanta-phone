-- vanta-phone server: shared helpers, the per-character app store, device items.
-- Each app's server logic is in its own file (messages, calls, bank, garage, jobs, social, camera).

Core = exports['vanta-core']:GetCoreObject()
AddEventHandler('Vanta:Server:UpdateObject', function() Core = exports['vanta-core']:GetCoreObject() end)

Phone = {}

CreateThread(function()
    local ok, err = exports['vanta-core']:ExecuteSqlFile(GetCurrentResourceName(), 'schema.sql')
    if not ok then print(('^1vanta-phone: database setup failed: %s^0'):format(tostring(err))) end
end)

-- ── Players ────────────────────────────────────────────────────────────────

--- The loaded character for a player, or nil.
function Phone.Player(src)
    return Core.Functions.GetPlayer(src)
end

function Phone.Number(Player)
    return Player and Player.PlayerData.charinfo and tostring(Player.PlayerData.charinfo.phone or '') or ''
end

function Phone.Name(Player)
    local c = Player.PlayerData.charinfo or {}
    return ((c.firstname or '') .. ' ' .. (c.lastname or '')):gsub('^%s+', ''):gsub('%s+$', '')
end

--- The online player with this phone number, or nil.
function Phone.PlayerByNumber(number)
    number = tostring(number or '')
    if number == '' then return nil end
    return Core.Functions.GetPlayerByPhone(number) or Core.Functions.GetPlayerByPhone(tonumber(number))
end

--- Keeps only digits; phone numbers are stored as plain digit strings.
function Phone.CleanNumber(number)
    return (tostring(number or ''):gsub('%D', '')):sub(1, 15)
end

local function hasAny(src, items)
    local inventory = exports[Core.Config.Integrations.Inventory]
    for _, item in ipairs(items) do
        if inventory:HasItem(src, item, 1) then return true end
    end
    return false
end

function Phone.HasPhone(src) return hasAny(src, Config.Phone.Items) end
function Phone.HasTablet(src) return hasAny(src, Config.Tablet.Items) end

--- Whether this player can use their phone right now (dead/cuffed players can't).
function Phone.CanUse(src)
    local Player = Phone.Player(src)
    if not Player then return false end
    local meta = Player.PlayerData.metadata or {}
    if meta.isdead or meta.inlaststand or meta.ishandcuffed then return false end
    return Phone.HasPhone(src) or Phone.HasTablet(src)
end

function Phone.Notify(src, title, message, color)
    TriggerClientEvent('vanta-phone:client:notify', src, { title = title, message = message, color = color })
end

-- ── Limits ─────────────────────────────────────────────────────────────────

local lastAction = {} -- [src][kind] = ms

--- True if `kind` may run for this player now (at most once per `seconds`).
function Phone.RateLimit(src, kind, seconds)
    local now = GetGameTimer()
    local t = lastAction[src] or {}
    if t[kind] and now - t[kind] < seconds * 1000 then return false end
    t[kind] = now
    lastAction[src] = t
    return true
end

function Phone.Text(value, maxLength)
    if type(value) ~= 'string' and type(value) ~= 'number' then return nil end
    local text = tostring(value):gsub('^%s+', ''):gsub('%s+$', '')
    if text == '' then return nil end
    return text:sub(1, maxLength)
end

--- An image URL from an allowed host (or a photo this server uploaded), else nil.
function Phone.ImageUrl(url)
    if type(url) ~= 'string' or #url > 512 then return nil end
    local host = url:match('^https://([^/:?#]+)')
    if not host then return nil end
    host = host:lower()
    for _, allowed in ipairs(Config.ImageHosts) do
        if host == allowed or host:sub(-(#allowed + 1)) == '.' .. allowed then return url end
    end
    if Phone.IsUploadedPhoto and Phone.IsUploadedPhoto(url) then return url end
    return nil
end

--- Registers a server callback the phone calls. Runs only for loaded characters who have a device.
--- @param name string
--- @param fn fun(src: number, Player: table, data: table): any
function Phone.Callback(name, fn)
    Core.Functions.CreateCallback('vanta-phone:' .. name, function(source, cb, data)
        local Player = Phone.Player(source)
        if not Player or not Phone.CanUse(source) then return cb(nil) end
        local ok, result = pcall(fn, source, Player, type(data) == 'table' and data or {})
        if not ok then
            print(('^1vanta-phone: %s failed: %s^0'):format(name, result))
            return cb(nil)
        end
        cb(result)
    end)
end

-- ── App store (per character) ──────────────────────────────────────────────
-- The devices' own settings and simple app data (notes, calendar, contacts, home layout...) are a
-- key/value store per character, so they follow the character rather than the player's PC.

local function validKey(k)
    return type(k) == 'string' and #k > 0 and #k <= 80 and k:match('^[%w_%.%-]+$') ~= nil
end

Phone.Callback('kvLoad', function(_, Player)
    local rows = MySQL.query.await('SELECT k, v FROM phone_kv WHERE citizenid = ?', { Player.PlayerData.citizenid })
    local data = {}
    for _, row in ipairs(rows or {}) do data[row.k] = row.v end
    return data
end)

-- Writes are batched by the page: { set = { [k] = v }, remove = { k, ... } }
Phone.Callback('kvSave', function(src, Player, data)
    if not Phone.RateLimit(src, 'kvSave', 0.5) then return false end
    local cid = Player.PlayerData.citizenid
    local count = MySQL.scalar.await('SELECT COUNT(*) FROM phone_kv WHERE citizenid = ?', { cid }) or 0
    for k, v in pairs(type(data.set) == 'table' and data.set or {}) do
        if validKey(k) and type(v) == 'string' and #v <= Config.Storage.MaxValueBytes then
            local exists = MySQL.scalar.await('SELECT 1 FROM phone_kv WHERE citizenid = ? AND k = ?', { cid, k })
            if exists or count < Config.Storage.MaxKeys then
                MySQL.prepare.await('INSERT INTO phone_kv (citizenid, k, v) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', { cid, k, v })
                if not exists then count += 1 end
            end
        end
    end
    for _, k in ipairs(type(data.remove) == 'table' and data.remove or {}) do
        if validKey(k) then
            MySQL.prepare.await('DELETE FROM phone_kv WHERE citizenid = ? AND k = ?', { cid, k })
        end
    end
    return true
end)

-- ── Who am I ───────────────────────────────────────────────────────────────

Phone.Callback('me', function(src, Player)
    return {
        number = Phone.Number(Player),
        name = Phone.Name(Player),
        citizenid = Player.PlayerData.citizenid,
        hasPhone = Phone.HasPhone(src),
        hasTablet = Phone.HasTablet(src),
    }
end)

-- ── Devices ────────────────────────────────────────────────────────────────

for _, item in ipairs(Config.Tablet.Items) do
    Core.Functions.CreateUseableItem(item, function(source)
        TriggerClientEvent('vanta-phone:client:toggle', source, 'tablet')
    end)
end
for _, item in ipairs(Config.Phone.Items) do
    Core.Functions.CreateUseableItem(item, function(source)
        TriggerClientEvent('vanta-phone:client:toggle', source, 'phone')
    end)
end

-- The client asks before opening, so a player without the item (or dead, or cuffed) can't open it
Core.Functions.CreateCallback('vanta-phone:canOpen', function(source, cb, device)
    local Player = Phone.Player(source)
    if not Player then return cb(false) end
    local meta = Player.PlayerData.metadata or {}
    if meta.isdead or meta.inlaststand or meta.ishandcuffed then return cb(false) end
    cb(device == 'tablet' and Phone.HasTablet(source) or (device == 'phone' and Phone.HasPhone(source)))
end)

AddEventHandler('playerDropped', function()
    lastAction[source] = nil
end)
