-- Garage app: the character's vehicles from player_vehicles (the table qb-vehicleshop and qb-garages use).
-- Shows where each one is, and finds vehicles that are out on the map.

local hasTable = nil

local function tableExists()
    if hasTable == nil then
        hasTable = (MySQL.scalar.await([[
            SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'player_vehicles'
        ]]) or 0) > 0
    end
    return hasTable
end

local STATE = { [0] = 'out', [1] = 'garage', [2] = 'impound' }

local function trim(plate)
    return (tostring(plate or ''):gsub('^%s+', ''):gsub('%s+$', ''))
end

--- The vehicle with this plate if it's spawned on the map.
local function findSpawned(plate)
    plate = trim(plate)
    for _, vehicle in ipairs(GetAllVehicles()) do
        if trim(GetVehicleNumberPlateText(vehicle)) == plate then return vehicle end
    end
end

Phone.Callback('garageLoad', function(_, Player)
    if not tableExists() then return { available = false, vehicles = {} } end
    local rows = MySQL.query.await('SELECT vehicle, plate, garage, fuel, engine, body, state FROM player_vehicles WHERE citizenid = ?',
        { Player.PlayerData.citizenid }) or {}
    local list = {}
    for _, r in ipairs(rows) do
        local shared = Core.Shared.Vehicles[r.vehicle] or {}
        local state = STATE[tonumber(r.state) or 1] or 'garage'
        list[#list + 1] = {
            model = r.vehicle,
            name = shared.name or r.vehicle,
            brand = shared.brand,
            plate = trim(r.plate),
            garage = r.garage,
            state = state,
            fuel = math.floor(tonumber(r.fuel) or 100),
            engine = math.floor((tonumber(r.engine) or 1000) / 10),
            body = math.floor((tonumber(r.body) or 1000) / 10),
            spawned = state == 'out' and findSpawned(r.plate) ~= nil,
        }
    end
    table.sort(list, function(a, b) return a.name < b.name end)
    return { available = true, vehicles = list }
end)

--- Where an owned vehicle that's out is, for a waypoint.
Phone.Callback('garageLocate', function(_, Player, data)
    if not tableExists() then return nil end
    local plate = trim(data.plate)
    local owned = MySQL.scalar.await('SELECT 1 FROM player_vehicles WHERE citizenid = ? AND plate = ?', { Player.PlayerData.citizenid, plate })
    if not owned then return nil end
    local vehicle = findSpawned(plate)
    if not vehicle then return nil end
    local c = GetEntityCoords(vehicle)
    return { x = c.x, y = c.y }
end)

--- "Call a mechanic" from the Garage app. vanta-mechanicjob reads the caller's position, rate-limits and
--- notifies the caller itself; the phone only passes on a capped message.
Phone.Callback('garageCallMechanic', function(src, _, data)
    if GetResourceState('vanta-mechanicjob') ~= 'started' then return { ok = false, error = 'unavailable' } end
    local message = type(data) == 'table' and type(data.message) == 'string' and data.message:sub(1, 120) or nil
    local ok, err = exports['vanta-mechanicjob']:CallMechanic(src, message)
    return { ok = ok == true, error = not ok and err or nil }
end)
