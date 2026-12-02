-- Social apps, shared by everyone in the city: LifeInvader (ads), Bleeter (short posts), Weazel News
-- (stories by reporters) and InstaPic (photos, likes, comments, verified badge).

local APPS = { lifeinvader = true, bleeter = true, weazel = true, instapic = true }

-- ── InstaPic profiles ──────────────────────────────────────────────────────

local profiles = {} -- [citizenid] = { username, avatar, verified }

local function slug(text)
    return (text:lower():gsub('[^%w]+', '.'):gsub('^%.+', ''):gsub('%.+$', '')):sub(1, 24)
end

--- The character's InstaPic profile, created the first time (username from their name).
local function profileOf(Player)
    local cid = Player.PlayerData.citizenid
    if profiles[cid] then return profiles[cid] end
    local row = MySQL.single.await('SELECT username, avatar, verified FROM phone_profiles WHERE citizenid = ?', { cid })
    if not row then
        local base = slug(Phone.Name(Player))
        if base == '' then base = 'user' end
        local username, n = base, 1
        while MySQL.scalar.await('SELECT 1 FROM phone_profiles WHERE username = ?', { username }) do
            n += 1
            username = base .. n
        end
        MySQL.insert.await('INSERT INTO phone_profiles (citizenid, username) VALUES (?, ?)', { cid, username })
        row = { username = username, avatar = nil, verified = 0 }
    end
    profiles[cid] = { username = row.username, avatar = row.avatar, verified = row.verified == 1 or row.verified == true }
    return profiles[cid]
end

local function isVerified(src, Player)
    return IsPlayerAceAllowed(src, Config.InstaPic.VerifiedAce) or profileOf(Player).verified
end

local function canModerate(src)
    return IsPlayerAceAllowed(src, 'vanta.phone.moderate') or Core.Functions.HasPermission(src, 'admin') or Core.Functions.HasPermission(src, 'god')
end

local function authorFor(app, Player)
    local c = Player.PlayerData.charinfo or {}
    if app == 'bleeter' then
        return '@' .. ((c.firstname or '') .. (c.lastname or '')):gsub('%s', '')
    elseif app == 'instapic' then
        return profileOf(Player).username
    end
    return Phone.Name(Player)
end

Phone.Callback('instapicProfile', function(src, Player)
    local p = profileOf(Player)
    return { username = p.username, avatar = p.avatar, verified = isVerified(src, Player), canVerify = IsPlayerAceAllowed(src, Config.InstaPic.VerifyGrantAce) }
end)

Phone.Callback('instapicAvatar', function(src, Player, data)
    if not Phone.RateLimit(src, 'avatar', 5) then return nil end
    local url = data.url and Phone.ImageUrl(data.url) or nil
    if data.url and not url then return { error = 'image' } end
    local p = profileOf(Player)
    p.avatar = url
    MySQL.update.await('UPDATE phone_profiles SET avatar = ? WHERE citizenid = ?', { url, Player.PlayerData.citizenid })
    return { avatar = url }
end)

-- ── Feeds ──────────────────────────────────────────────────────────────────

local function decorate(rows, src, Player)
    if #rows == 0 then return rows end
    local ids = {}
    for i, r in ipairs(rows) do ids[i] = r.id end
    local liked = {}
    for _, l in ipairs(MySQL.query.await(('SELECT post_id FROM phone_post_likes WHERE citizenid = ? AND post_id IN (%s)'):format(table.concat(ids, ',')),
        { Player.PlayerData.citizenid }) or {}) do
        liked[l.post_id] = true
    end
    local comments = {}
    for _, c in ipairs(MySQL.query.await(('SELECT post_id, author, body FROM phone_post_comments WHERE post_id IN (%s) ORDER BY id'):format(table.concat(ids, ','))) or {}) do
        comments[c.post_id] = comments[c.post_id] or {}
        table.insert(comments[c.post_id], { user = c.author, text = c.body })
    end
    local me = Player.PlayerData.citizenid
    local moderator = canModerate(src)
    for _, r in ipairs(rows) do
        r.liked = liked[r.id] == true
        r.comments = comments[r.id] or {}
        r.mine = r.citizenid == me
        r.canDelete = r.mine or moderator
        r.citizenid = nil
    end
    return rows
end

Phone.Callback('socialFeed', function(src, Player, data)
    local app = data.app
    if not APPS[app] then return nil end
    local rows = MySQL.query.await([[
        SELECT p.id, p.citizenid, p.author, p.body, p.image, p.likes, UNIX_TIMESTAMP(p.created_at) * 1000 AS at,
               pr.avatar, pr.verified
        FROM phone_posts p LEFT JOIN phone_profiles pr ON pr.citizenid = p.citizenid
        WHERE p.app = ? ORDER BY p.id DESC LIMIT ?
    ]], { app, Config.Social.FeedLength }) or {}
    for _, r in ipairs(rows) do r.verified = r.verified == 1 or r.verified == true end
    return decorate(rows, src, Player)
end)

Phone.Callback('socialPost', function(src, Player, data)
    local app = data.app
    if not APPS[app] then return { error = 'invalid' } end
    local text = Phone.Text(data.text or '', Config.Social.MaxPostLength) or ''
    local image = nil
    if data.image and data.image ~= '' then
        image = Phone.ImageUrl(data.image)
        if not image then return { error = 'image' } end
    end
    if app == 'instapic' and not image then return { error = 'image' } end
    if text == '' and not image then return { error = 'empty' } end
    if app == 'weazel' then
        local job = Player.PlayerData.job or {}
        if not Config.Social.WeazelJobs[job.name] then return { error = 'reporters' } end
        -- with vanta-newsjob, reporters must also be on duty
        if GetResourceState('vanta-newsjob') == 'started' and not exports['vanta-newsjob']:CanPublish(src) then return { error = 'reporters' } end
    end
    if not Phone.RateLimit(src, 'post_' .. app, Config.Social.PostCooldown) then return { error = 'slow' } end
    if app == 'lifeinvader' and Config.Social.LifeInvaderPrice > 0 then
        if not Player.Functions.RemoveMoney('bank', Config.Social.LifeInvaderPrice, 'lifeinvader-ad') then return { error = 'funds' } end
    end

    local author = authorFor(app, Player)
    local id = MySQL.insert.await('INSERT INTO phone_posts (app, citizenid, author, body, image) VALUES (?, ?, ?, ?, ?)',
        { app, Player.PlayerData.citizenid, author, text, image })
    local post = { id = id, author = author, body = text, image = image, likes = 0, at = os.time() * 1000 }
    if app == 'instapic' then
        local p = profileOf(Player)
        post.avatar, post.verified = p.avatar, isVerified(src, Player)
    end
    -- everyone with the app open sees it arrive; Weazel stories and ads also notify
    TriggerClientEvent('vanta-phone:client:newPost', -1, app, post, app == 'weazel' or app == 'lifeinvader')
    return { ok = true, post = post }
end)

Phone.Callback('socialLike', function(src, Player, data)
    local id = tonumber(data.id)
    if not id or not Phone.RateLimit(src, 'like', 0.3) then return nil end
    local cid = Player.PlayerData.citizenid
    if not MySQL.scalar.await('SELECT 1 FROM phone_posts WHERE id = ?', { id }) then return nil end
    local liked = MySQL.scalar.await('SELECT 1 FROM phone_post_likes WHERE post_id = ? AND citizenid = ?', { id, cid })
    if liked then
        MySQL.prepare.await('DELETE FROM phone_post_likes WHERE post_id = ? AND citizenid = ?', { id, cid })
        MySQL.prepare.await('UPDATE phone_posts SET likes = GREATEST(likes - 1, 0) WHERE id = ?', { id })
    else
        MySQL.prepare.await('INSERT IGNORE INTO phone_post_likes (post_id, citizenid) VALUES (?, ?)', { id, cid })
        MySQL.prepare.await('UPDATE phone_posts SET likes = likes + 1 WHERE id = ?', { id })
    end
    return { liked = not liked, likes = MySQL.scalar.await('SELECT likes FROM phone_posts WHERE id = ?', { id }) or 0 }
end)

Phone.Callback('socialComment', function(src, Player, data)
    local id = tonumber(data.id)
    local text = Phone.Text(data.text, 300)
    if not id or not text then return nil end
    if not Phone.RateLimit(src, 'comment', Config.Social.CommentCooldown) then return { error = 'slow' } end
    local app = MySQL.scalar.await('SELECT app FROM phone_posts WHERE id = ?', { id })
    if not app then return nil end
    local author = authorFor(app, Player)
    MySQL.insert.await('INSERT INTO phone_post_comments (post_id, citizenid, author, body) VALUES (?, ?, ?, ?)',
        { id, Player.PlayerData.citizenid, author, text })
    return { ok = true, comment = { user = author, text = text } }
end)

Phone.Callback('socialDelete', function(src, Player, data)
    local id = tonumber(data.id)
    if not id then return false end
    local owner = MySQL.scalar.await('SELECT citizenid FROM phone_posts WHERE id = ?', { id })
    if not owner or (owner ~= Player.PlayerData.citizenid and not canModerate(src)) then return false end
    MySQL.prepare.await('DELETE FROM phone_post_comments WHERE post_id = ?', { id })
    MySQL.prepare.await('DELETE FROM phone_post_likes WHERE post_id = ?', { id })
    MySQL.prepare.await('DELETE FROM phone_posts WHERE id = ?', { id })
    return true
end)

-- ── Verified badge commands ────────────────────────────────────────────────

local function setVerified(src, args, value)
    if src ~= 0 and not IsPlayerAceAllowed(src, Config.InstaPic.VerifyGrantAce) then
        return Phone.Notify(src, 'InstaPic', 'No permission to verify accounts', '#e1306c')
    end
    local target = Phone.Player(tonumber(args[1]) or -1)
    if not target then
        if src == 0 then print('Usage: instaverify [id]') else Phone.Notify(src, 'InstaPic', 'Usage: /instaverify [id]', '#e1306c') end
        return
    end
    local p = profileOf(target)
    p.verified = value
    MySQL.update.await('UPDATE phone_profiles SET verified = ? WHERE citizenid = ?', { value and 1 or 0, target.PlayerData.citizenid })
    local message = (value and 'Verified %s' or 'Removed verified from %s'):format(p.username)
    if src == 0 then print(message) else Phone.Notify(src, 'InstaPic', message, '#3897f0') end
    if value then Phone.Notify(target.PlayerData.source, 'InstaPic', 'Your account is now verified', '#3897f0') end
end

RegisterCommand('instaverify', function(src, args) setVerified(src, args, true) end, false)
RegisterCommand('instaunverify', function(src, args) setVerified(src, args, false) end, false)

AddEventHandler('Vanta:Server:OnPlayerUnload', function(src)
    local Player = Phone.Player(src)
    if Player then profiles[Player.PlayerData.citizenid] = nil end
end)
