-- Security and behaviour tests for vanta-phone's server code, run with stock Lua 5.4 against fake natives,
-- a fake Vanta Core, a fake inventory and a small in-memory stand-in for the database.
-- Usage (from the repo root): lua tools/test_server.lua
local failures, passes = 0, 0
local realPrint = print
local function check(name, cond, detail)
    if cond then passes = passes + 1 else
        failures = failures + 1
        realPrint('FAIL ' .. name .. (detail ~= nil and (': ' .. tostring(detail)) or ''))
    end
end
print = function() end

local function toPlainLua(src)
    src = src:gsub('`([^`\n]*)`', "joaat('%1')")
    src = src:gsub('([%w_%.%[%]\'"]+)%s*([%+%-%*/])=%s*', '%1 = %1 %2 ')
    return src
end
local function loadFile(path)
    local f = assert(io.open(path, 'rb'))
    local src = f:read('a')
    f:close()
    assert(load(toPlainLua(src), '@' .. path, 't'))()
end

-- ── fake natives ──
local now, timeouts = 0, {}
function GetGameTimer() return now end
function SetTimeout(ms, fn) timeouts[#timeouts + 1] = { at = now + ms, fn = fn } end
local function advance(ms)
    now = now + ms
    for i = #timeouts, 1, -1 do
        if timeouts[i].at <= now then local t = table.remove(timeouts, i) t.fn() end
    end
end
function CreateThread() end
function Wait() end
function GetCurrentResourceName() return 'vanta-phone' end
local banking = false
function GetResourceState(name) return (name == 'pma-voice' or (banking and name == 'vanta-banking')) and 'started' or 'missing' end
function GetConvar(_, d) return d end
local vecMeta = {}
vecMeta.__sub = function(a, b) return setmetatable({ x = a.x - b.x, y = a.y - b.y, z = a.z - b.z }, vecMeta) end
vecMeta.__len = function(v) return math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) end
local function vec(x, y, z) return setmetatable({ x = x, y = y, z = z }, vecMeta) end
local positions, routing = {}, {}
function GetPlayerPed(src) return positions[src] and src or 0 end
function GetEntityCoords(ped) return positions[ped] end
function GetPlayerRoutingBucket(src) return routing[src] or 0 end
function GetPlayers() local list = {} for src in pairs(positions) do list[#list + 1] = tostring(src) end return list end
local aces = {}
function IsPlayerAceAllowed(src, ace) return aces[src .. ace] == true end
local sent = {}
function TriggerClientEvent(name, target, ...) sent[#sent + 1] = { name = name, target = target, args = { ... } } end
local handlers = {}
function AddEventHandler(name, fn) handlers[name] = handlers[name] or {} table.insert(handlers[name], fn) end
function TriggerEvent(name, ...) for _, fn in ipairs(handlers[name] or {}) do fn(...) end end
local commands = {}
function RegisterCommand(name, fn) commands[name] = fn end
function GetAllVehicles() return {} end
json = { encode = function() return '{}' end, decode = function() return {} end }
promise = { new = function() return {} end }
local function lastSent(name, target)
    for i = #sent, 1, -1 do if sent[i].name == name and (not target or sent[i].target == target) then return sent[i] end end
end

-- ── fake database: just enough SQL for these files ──
local db = { kv = {}, texts = {}, calls = {}, posts = {}, likes = {}, comments = {}, profiles = {}, banklog = {} }
local nextId = 0
local function id() nextId = nextId + 1 return nextId end
MySQL = { query = {}, scalar = {}, single = {}, insert = {}, update = {}, prepare = {} }
function MySQL.scalar.await(sql, p)
    if sql:find('COUNT%(%*%) FROM phone_kv') then local n = 0 for k in pairs(db.kv) do if k:find('^' .. p[1] .. '|') then n = n + 1 end end return n end
    if sql:find('SELECT 1 FROM phone_kv') then return db.kv[p[1] .. '|' .. p[2]] and 1 or nil end
    if sql:find('SELECT 1 FROM phone_profiles WHERE username') then for _, pr in pairs(db.profiles) do if pr.username == p[1] then return 1 end end return nil end
    if sql:find('SELECT citizenid FROM phone_posts') then return db.posts[p[1]] and db.posts[p[1]].citizenid end
    if sql:find('SELECT 1 FROM phone_posts') then return db.posts[p[1]] and 1 or nil end
    if sql:find('SELECT app FROM phone_posts') then return db.posts[p[1]] and db.posts[p[1]].app end
    if sql:find('SELECT 1 FROM phone_post_likes') then return db.likes[p[1] .. '|' .. p[2]] and 1 or nil end
    if sql:find('SELECT likes FROM phone_posts') then return db.posts[p[1]].likes end
    return nil
end
function MySQL.single.await(sql, p)
    if sql:find('FROM phone_profiles') then return db.profiles[p[1]] end
end
function MySQL.insert.await(sql, p)
    if sql:find('INTO phone_texts') then local i = id() db.texts[i] = { sender = p[1], receiver = p[2], body = p[3] } return i end
    if sql:find('INTO phone_profiles') then db.profiles[p[1]] = { username = p[2], verified = 0 } return 1 end
    if sql:find('INTO phone_posts') then local i = id() db.posts[i] = { app = p[1], citizenid = p[2], author = p[3], body = p[4], image = p[5], likes = 0 } return i end
    if sql:find('INTO phone_post_comments') then local i = id() db.comments[i] = { post = p[1], body = p[4] } return i end
    return id()
end
setmetatable(MySQL.insert, { __call = function(_, sql, p)
    if sql:find('INTO phone_calls') then db.calls[#db.calls + 1] = { caller = p[1], callee = p[2], status = p[3] } end
    if sql:find('INTO phone_bank_log') then db.banklog[#db.banklog + 1] = p end
end })
function MySQL.prepare.await(sql, p)
    if sql:find('INSERT INTO phone_kv') then db.kv[p[1] .. '|' .. p[2]] = p[3] end
    if sql:find('DELETE FROM phone_kv') then db.kv[p[1] .. '|' .. p[2]] = nil end
    if sql:find('INSERT IGNORE INTO phone_post_likes') then db.likes[p[1] .. '|' .. p[2]] = true end
    if sql:find('DELETE FROM phone_post_likes WHERE post_id = %? AND') then db.likes[p[1] .. '|' .. p[2]] = nil end
    if sql:find('likes = likes %+ 1') then db.posts[p[1]].likes = db.posts[p[1]].likes + 1 end
    if sql:find('GREATEST') then db.posts[p[1]].likes = math.max(0, db.posts[p[1]].likes - 1) end
    if sql:find('DELETE FROM phone_posts') then db.posts[p[1]] = nil end
end
function MySQL.update.await(sql, p)
    if sql:find('SET verified') then db.profiles[p[2]].verified = p[1] end
end
function MySQL.query.await() return {} end

-- ── fake inventory and core ──
local items = {}
local inventory = {}
function inventory:HasItem(src, item) return items[src] and items[src][item] == true end

local players, callbacks, useable = {}, {}, {}
local Core = {
    Config = { Integrations = { Inventory = 'vanta-inventory' } },
    Shared = { Jobs = { unemployed = { label = 'Civilian', grades = { ['0'] = { payment = 10 } } }, taxi = { label = 'Taxi', grades = { ['0'] = { payment = 50 } } }, police = { label = 'Police', grades = { ['0'] = { payment = 50 } } } }, Vehicles = {} },
    Functions = {},
}
function Core.Functions.GetPlayer(src) return players[src] end
function Core.Functions.GetPlayerByPhone(number) for _, p in pairs(players) do if p.PlayerData.charinfo.phone == number then return p end end end
function Core.Functions.CreateCallback(name, fn) callbacks[name] = fn end
function Core.Functions.CreateUseableItem(name, fn) useable[name] = fn end
function Core.Functions.HasPermission() return false end

local voice = {}
local resources = {
    ['vanta-core'] = { GetCoreObject = function() return Core end, ExecuteSqlFile = function() return true end },
    ['vanta-inventory'] = inventory,
    ['pma-voice'] = { setPlayerCall = function(_, src, channel) voice[src] = channel end },
}
local exported = {}
exports = setmetatable({}, { __call = function(_, n, fn) exported[n] = fn end, __index = function(_, n) return resources[n] end })

local function newPlayer(src, number, job)
    local p = { PlayerData = { source = src, citizenid = 'CID' .. src, charinfo = { firstname = 'First' .. src, lastname = 'Last', phone = number },
        metadata = {}, job = { name = job or 'unemployed', label = 'x', grade = { level = 0, payment = 10 }, onduty = true }, money = { bank = 1000, cash = 50 } }, Functions = {} }
    function p.Functions.RemoveMoney(kind, amount)
        if p.PlayerData.money[kind] < amount then return false end
        p.PlayerData.money[kind] = p.PlayerData.money[kind] - amount
        return true
    end
    function p.Functions.AddMoney(kind, amount) p.PlayerData.money[kind] = p.PlayerData.money[kind] + amount return true end
    function p.Functions.SetJob(name) p.PlayerData.job = { name = name, label = Core.Shared.Jobs[name].label, grade = { level = 0, payment = 50 } } end
    function p.Functions.SetJobDuty(v) p.PlayerData.job.onduty = v end
    players[src] = p
    items[src] = { phone = true }
    return p
end

local function call(src, name, data)
    local result
    _G.source = src
    callbacks['vanta-phone:' .. name](src, function(r) result = r end, data)
    _G.source = nil
    return result
end

loadFile('config.lua')
for _, f in ipairs({ 'server/main.lua', 'server/messages.lua', 'server/contacts.lua', 'server/calls.lua', 'server/bank.lua', 'server/garage.lua', 'server/jobs.lua', 'server/social.lua', 'server/camera.lua' }) do
    loadFile(f)
end

local A = newPlayer(1, '5550000001')
local B = newPlayer(2, '5550000002')
local C = newPlayer(3, '5550000003')

-- ── devices ──
items[3] = {}
check('no phone item: every phone call refused', call(3, 'me', {}) == nil)
local opened
callbacks['vanta-phone:canOpen'](3, function(r) opened = r end, 'phone')
check('no phone item: can\'t open', opened == false)
items[3] = { phone = true }
C.PlayerData.metadata.ishandcuffed = true
check('cuffed: phone refused', call(3, 'me', {}) == nil)
C.PlayerData.metadata.ishandcuffed = false
check('me returns my number', call(1, 'me', {}).number == '5550000001')

-- ── storage ──
check('kv save', call(1, 'kvSave', { set = { phone_notes_v1 = '[1]' } }) == true and db.kv['CID1|phone_notes_v1'] == '[1]')
now = now + 1000
call(1, 'kvSave', { set = { ['bad key!'] = 'x', ['../x'] = 'y', big = string.rep('a', Config.Storage.MaxValueBytes + 1) } })
check('kv refuses bad keys and oversized values', db.kv['CID1|bad key!'] == nil and db.kv['CID1|../x'] == nil and db.kv['CID1|big'] == nil)
now = now + 1000
local many = {}
for i = 1, Config.Storage.MaxKeys + 10 do many['k' .. i] = 'v' end
call(1, 'kvSave', { set = many })
local count = 0
for k in pairs(db.kv) do if k:find('^CID1|') then count = count + 1 end end
check('kv key limit per character', count == Config.Storage.MaxKeys, count)

-- ── texts ──
sent = {}
local m = call(1, 'messagesSend', { number = '(555) 000-0002', text = '  hi  ' })
check('text stored with clean numbers', m and m.to == '5550000002' and m.text == 'hi' and db.texts[m.id].sender == '5550000001')
check('text delivered live', lastSent('vanta-phone:client:text', 2) ~= nil)
check('texts are rate limited', call(1, 'messagesSend', { number = '5550000002', text = 'again' }).error == 'slow')
now = now + 1000
check('no empty texts', call(1, 'messagesSend', { number = '5550000002', text = '   ' }).error == 'invalid')
check('text length capped', #call(1, 'messagesSend', { number = '5550000002', text = string.rep('x', 900) }).text == Config.Messages.MaxLength)

-- ── calls ──
sent = {}
now = now + 5000
local started = call(1, 'callStart', { number = '5550000002' })
check('call rings the other phone', started and started.id and lastSent('vanta-phone:client:incomingCall', 2) ~= nil)
check('the caller can\'t answer their own call', call(1, 'callAnswer', { id = started.id }) == false)
check('someone else can\'t answer it', call(3, 'callAnswer', { id = started.id }) == false)
now = now + 3000
check('third caller gets busy', call(3, 'callStart', { number = '5550000002' }).error == 'busy_other')
check('callee answers', call(2, 'callAnswer', { id = started.id }) == true)
check('both on the same voice channel', voice[1] and voice[1] == voice[2] and voice[1] > 0)
check('an outsider can\'t hang it up', call(3, 'callHangup', { id = started.id }) == false)
check('hang up', call(2, 'callHangup', { id = started.id }) == true)
check('voice channel cleared', voice[1] == 0 and voice[2] == 0)
check('call logged as answered', db.calls[#db.calls].status == 'answered')
now = now + 3000
local missed = call(1, 'callStart', { number = '5550000002' })
advance(Config.Calls.RingSeconds * 1000 + 10)
check('unanswered call ends as missed', db.calls[#db.calls].status == 'missed' and lastSent('vanta-phone:client:callEnded', 1) ~= nil, missed and missed.id)
now = now + 3000
check('calling a number nobody has', call(1, 'callStart', { number = '5559999999' }).error == 'unavailable')

-- ── bank ──
now = now + 3000
check('transfer more than the balance refused', call(1, 'bankTransfer', { number = '5550000002', amount = 5000 }).error == 'funds' and A.PlayerData.money.bank == 1000)
now = now + 3000
check('negative transfer refused', call(1, 'bankTransfer', { number = '5550000002', amount = -500 }).error == 'amount' and B.PlayerData.money.bank == 1000)
now = now + 3000
check('fractional amounts are rounded down', call(1, 'bankTransfer', { number = '5550000002', amount = 0.5 }).error == 'amount')
now = now + 3000
check('transfer to self refused', call(1, 'bankTransfer', { number = '5550000001', amount = 10 }).error == 'self')
now = now + 3000
local t = call(1, 'bankTransfer', { number = '5550000002', amount = 250 })
check('transfer moves money', t.ok and A.PlayerData.money.bank == 750 and B.PlayerData.money.bank == 1250)
check('transfer logged for both', #db.banklog >= 1)
check('transfers are rate limited', call(1, 'bankTransfer', { number = '5550000002', amount = 1 }).error == 'slow')

-- ── jobs ──
check('take a self-service job', call(1, 'jobsTake', { name = 'taxi' }).current.name == 'taxi')
now = now + 20000
check('can\'t take a job that isn\'t self-service', call(1, 'jobsTake', { name = 'police' }) == nil and A.PlayerData.job.name == 'taxi')

-- ── social ──
check('image hosts: allowed', Phone.ImageUrl('https://i.imgur.com/abc.png') ~= nil)
check('image hosts: lookalike refused', Phone.ImageUrl('https://i.imgur.com.evil.com/x.png') == nil and Phone.ImageUrl('https://evilimgur.com/x.png') == nil)
check('image hosts: http and data refused', Phone.ImageUrl('http://i.imgur.com/x.png') == nil and Phone.ImageUrl('data:image/png;base64,AAAA') == nil)
check('weazel: only reporters publish', call(1, 'socialPost', { app = 'weazel', text = 'news' }).error == 'reporters')
local post = call(1, 'socialPost', { app = 'bleeter', text = 'hello city' })
check('bleet posted', post.ok and db.posts[post.post.id].author == '@First1Last')
check('posts have a cooldown', call(1, 'socialPost', { app = 'bleeter', text = 'again' }).error == 'slow')
check('instapic needs an allowed image', call(2, 'socialPost', { app = 'instapic', text = 'x', image = 'https://evil.com/a.png' }).error == 'image')
check('unknown app refused', call(2, 'socialPost', { app = 'darkweb', text = 'x' }).error == 'invalid')
local before = B.PlayerData.money.bank
check('lifeinvader ad is paid', call(2, 'socialPost', { app = 'lifeinvader', text = 'selling car' }).ok and B.PlayerData.money.bank == before - Config.Social.LifeInvaderPrice)
local liked = call(2, 'socialLike', { id = post.post.id })
check('like', liked.liked == true and liked.likes == 1)
now = now + 1000
local unliked = call(2, 'socialLike', { id = post.post.id })
check('like again removes it (one like per character)', unliked.liked == false and unliked.likes == 0)
check('someone else can\'t delete my post', call(2, 'socialDelete', { id = post.post.id }) == false and db.posts[post.post.id] ~= nil)
check('I can delete my post', call(1, 'socialDelete', { id = post.post.id }) == true and db.posts[post.post.id] == nil)
local profile = call(3, 'instapicProfile', {})
check('instapic username from the character name', profile.username == 'first3.last')
commands['instaverify'](3, { '3' })
check('instaverify needs the ACE', db.profiles.CID3.verified == 0)
aces['1' .. Config.InstaPic.VerifyGrantAce] = true
commands['instaverify'](1, { '3' })
check('instaverify with the ACE', db.profiles.CID3.verified == 1)

-- ── sharing your number ──
do
    positions = { [1] = vec(0, 0, 0), [2] = vec(1.5, 0, 0), [3] = vec(40, 0, 0) }
    sent = {}
    now = now + 10000
    local res = call(1, 'contactShare', {})
    local offer = lastSent('vanta-phone:client:contactOffer', 2)
    check('share reaches the person next to you', res.count == 1 and offer ~= nil, res.count)
    check('the offer carries your real name and number', offer and offer.args[1].number == '5550000001' and offer.args[1].name == 'First1 Last')
    check('nobody across the street gets it', lastSent('vanta-phone:client:contactOffer', 3) == nil)
    check('sharing has a cooldown', call(1, 'contactShare', {}).error == 'slow')
    now = now + 10000
    routing[2] = 777
    sent = {}
    check('someone in another world (bucket) does not get it', call(1, 'contactShare', {}).count == 0)
    routing[2] = nil
    items[2] = {}
    now = now + 10000
    check('someone without a phone does not get it', call(1, 'contactShare', {}).count == 0)
    items[2] = { phone = true }
end

-- ── camera ──
check('camera not set up without screenshot-basic and a key', call(1, 'cameraShoot', {}).error == 'setup')
local decoded = Phone.Base64Decode('SGVsbG8sIFZhbnRhIQ==')
check('base64 decoder', decoded == 'Hello, Vanta!', decoded)
check('base64 decoder, no padding', Phone.Base64Decode('YWI') == 'ab' and Phone.Base64Decode('YWJj') == 'abc')

-- ── Bank app with vanta-banking ──
local bankCalls = {}
resources['vanta-banking'] = { Phone = function(_, src, action, data)
    bankCalls[#bankCalls + 1] = { src = src, action = action, data = data }
    if action == 'Overview' then return { name = 'x', accounts = {} } end
    return { ok = true }
end }
check('without vanta-banking the phone keeps its own bank', call(1, 'bankFull', {}).full == false)
banking = true
check('with vanta-banking the app uses it', call(1, 'bankFull', {}).full == true)
now = now + 5000
check('statements are passed on', call(1, 'bankAction', { action = 'Statements', args = { account = 'checking' } }).ok and bankCalls[#bankCalls].action == 'Statements' and bankCalls[#bankCalls].src == 1)
local before = #bankCalls
for _, action in ipairs({ 'Withdraw', 'Deposit', 'TakeLoan', 'OpenAccount', 'Close', 'OrderCard', 'Overview' }) do
    now = now + 5000
    check('the phone refuses ' .. action, call(1, 'bankAction', { action = action }).error == 'error')
end
check('refused actions never reach the bank', #bankCalls == before)
banking = false

-- ── every server call the page can make is let through by the client ──
do
    local f = assert(io.open('client/main.lua', 'rb'))
    local client = f:read('a')
    f:close()
    local list = client:match('local RPC = (%b{})') or ''
    for name in pairs(callbacks) do
        local short = name:match('^vanta%-phone:(.+)$')
        if short and short ~= 'canOpen' then
            check('the client lets the page call ' .. short, list:find('[%s,{]' .. short .. ' = true') ~= nil)
        end
    end
end

realPrint(('%d passed, %d failed'):format(passes, failures))
os.exit(failures == 0 and 0 or 1)
