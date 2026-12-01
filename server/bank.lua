-- Bank app: the character's real balance, a log of every bank change, and transfers by phone number.

local LABELS = {
    ['paycheck'] = 'Paycheck',
    ['car-washed'] = 'Carwash',
    ['shop-purchase'] = 'Shop purchase',
}

local function label(reason, action)
    if type(reason) == 'string' and reason ~= '' and reason ~= 'unknown' then
        return LABELS[reason] or (reason:gsub('[-_]', ' '):gsub('^%l', string.upper))
    end
    return action == 'add' and 'Deposit' or 'Payment'
end

local skipNextLog = {} -- [src] = true while a transfer writes its own entries

-- Every change to a bank balance, from any resource
AddEventHandler('Vanta:Server:OnMoneyChange', function(src, moneyType, amount, action, reason)
    if moneyType ~= 'bank' or skipNextLog[src] or action == 'set' then return end
    local Player = Phone.Player(src)
    if not Player then return end
    local signed = action == 'remove' and -amount or amount
    MySQL.insert('INSERT INTO phone_bank_log (citizenid, label, amount, balance) VALUES (?, ?, ?, ?)',
        { Player.PlayerData.citizenid, label(reason, action):sub(1, 120), signed, Player.PlayerData.money.bank })
end)

Phone.Callback('bankLoad', function(_, Player)
    local rows = MySQL.query.await([[
        SELECT label, amount, balance, UNIX_TIMESTAMP(created_at) * 1000 AS at
        FROM phone_bank_log WHERE citizenid = ? ORDER BY id DESC LIMIT ?
    ]], { Player.PlayerData.citizenid, Config.Bank.HistoryLength }) or {}
    return {
        name = Phone.Name(Player),
        bank = Player.PlayerData.money.bank or 0,
        cash = Player.PlayerData.money.cash or 0,
        account = Player.PlayerData.charinfo.account,
        history = rows,
    }
end)

--- Sends money from this character's bank to the character with that phone number (who must be in the city).
Phone.Callback('bankTransfer', function(src, Player, data)
    local amount = math.floor(tonumber(data.amount) or 0)
    if amount < 1 or amount > Config.Bank.MaxTransfer then return { error = 'amount' } end
    local to = Phone.CleanNumber(data.number)
    local target = Phone.PlayerByNumber(to)
    if not target then return { error = 'unavailable' } end
    local targetSrc = target.PlayerData.source
    if targetSrc == src then return { error = 'self' } end
    if not Phone.RateLimit(src, 'transfer', 2) then return { error = 'slow' } end
    if (Player.PlayerData.money.bank or 0) < amount then return { error = 'funds' } end

    local fromName, toName = Phone.Name(Player), Phone.Name(target)
    skipNextLog[src], skipNextLog[targetSrc] = true, true
    local ok = Player.Functions.RemoveMoney('bank', amount, 'phone-transfer')
    if ok then target.Functions.AddMoney('bank', amount, 'phone-transfer') end
    skipNextLog[src], skipNextLog[targetSrc] = nil, nil
    if not ok then return { error = 'funds' } end

    MySQL.insert('INSERT INTO phone_bank_log (citizenid, label, amount, balance) VALUES (?, ?, ?, ?), (?, ?, ?, ?)', {
        Player.PlayerData.citizenid, ('Transfer to %s'):format(toName):sub(1, 120), -amount, Player.PlayerData.money.bank,
        target.PlayerData.citizenid, ('Transfer from %s'):format(fromName):sub(1, 120), amount, target.PlayerData.money.bank,
    })
    Phone.Notify(targetSrc, 'Bank', ('%s sent you $%s'):format(fromName, amount), '#0ba360')
    TriggerEvent('qb-log:server:CreateLog', 'banking', 'Phone transfer', 'green',
        ('%s (%s) sent $%d to %s (%s)'):format(fromName, Player.PlayerData.citizenid, amount, toName, target.PlayerData.citizenid))
    return { ok = true, bank = Player.PlayerData.money.bank }
end)
