-- Sharing your number with the people standing next to you. The server finds who is close enough and
-- sends them your name and number (from your character, not from the page), and they choose whether
-- to save it.

local SHARE_DISTANCE = 3.0

--- Returns how many people were offered the contact, or { error = ... }.
Phone.Callback('contactShare', function(src, Player)
    if not Phone.RateLimit(src, 'shareContact', 5) then return { error = 'slow' } end
    local number = Phone.Number(Player)
    if number == '' then return { error = 'invalid' } end
    local ped = GetPlayerPed(src)
    if ped == 0 then return { error = 'invalid' } end
    local here = GetEntityCoords(ped)
    local bucket = GetPlayerRoutingBucket(src)

    local offer = { name = Phone.Name(Player), number = number }
    local count = 0
    for _, id in ipairs(GetPlayers()) do
        local target = tonumber(id)
        if target ~= src and GetPlayerRoutingBucket(target) == bucket and Phone.Player(target) and Phone.CanUse(target) then
            local targetPed = GetPlayerPed(target)
            if targetPed ~= 0 and #(GetEntityCoords(targetPed) - here) <= SHARE_DISTANCE then
                TriggerClientEvent('vanta-phone:client:contactOffer', target, offer)
                count += 1
            end
        end
    end
    return { count = count }
end)
