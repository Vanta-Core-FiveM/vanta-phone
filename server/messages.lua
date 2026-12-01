-- Text messages between phone numbers. Stored, so texts to someone who is offline arrive when they
-- next open their phone.

--- Recent texts to and from this character's number, oldest first.
Phone.Callback('messagesLoad', function(_, Player)
    local number = Phone.Number(Player)
    if number == '' then return { number = number, texts = {} } end
    local rows = MySQL.query.await([[
        SELECT id, sender, receiver, body, is_read, UNIX_TIMESTAMP(created_at) * 1000 AS at
        FROM phone_texts WHERE sender = ? OR receiver = ?
        ORDER BY id DESC LIMIT ?
    ]], { number, number, Config.Messages.History }) or {}
    local texts = {}
    for i = #rows, 1, -1 do
        local r = rows[i]
        texts[#texts + 1] = { id = r.id, from = r.sender, to = r.receiver, text = r.body, read = r.is_read == true or r.is_read == 1, at = r.at } -- oxmysql returns TINYINT(1) as a boolean
    end
    return { number = number, texts = texts }
end)

Phone.Callback('messagesRead', function(_, Player, data)
    local other = Phone.CleanNumber(data.number)
    if other == '' then return false end
    MySQL.prepare.await('UPDATE phone_texts SET is_read = 1 WHERE receiver = ? AND sender = ? AND is_read = 0', { Phone.Number(Player), other })
    return true
end)

--- Sends a text. Returns the stored message, or { error = ... }.
Phone.Callback('messagesSend', function(src, Player, data)
    local from = Phone.Number(Player)
    local to = Phone.CleanNumber(data.number)
    local text = Phone.Text(data.text, Config.Messages.MaxLength)
    if from == '' or to == '' or not text then return { error = 'invalid' } end
    if to == from then return { error = 'self' } end
    if not Phone.RateLimit(src, 'text', 0.75) then return { error = 'slow' } end

    local id = MySQL.insert.await('INSERT INTO phone_texts (sender, receiver, body) VALUES (?, ?, ?)', { from, to, text })
    local message = { id = id, from = from, to = to, text = text, read = false, at = os.time() * 1000 }

    local target = Phone.PlayerByNumber(to)
    if target then
        TriggerClientEvent('vanta-phone:client:text', target.PlayerData.source, message, Phone.Name(Player))
    end
    return message
end)

-- For other resources (dispatch, jobs, NPC contacts): a text from any sender number or name
exports('SendText', function(fromNumber, toNumber, text)
    local to = Phone.CleanNumber(toNumber)
    text = Phone.Text(text, Config.Messages.MaxLength)
    if to == '' or not text then return false end
    local from = tostring(fromNumber or 'Unknown'):sub(1, 20)
    local id = MySQL.insert.await('INSERT INTO phone_texts (sender, receiver, body) VALUES (?, ?, ?)', { from, to, text })
    local target = Phone.PlayerByNumber(to)
    if target then
        TriggerClientEvent('vanta-phone:client:text', target.PlayerData.source,
            { id = id, from = from, to = to, text = text, read = false, at = os.time() * 1000 }, from)
    end
    return true
end)
