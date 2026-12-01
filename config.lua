Config = {}

-- ── Devices ────────────────────────────────────────────────────────────────
-- The phone opens with a key (and needs one of these items); the tablet opens by using its item.
Config.Phone = {
    Key = 'M',
    Items = { 'phone', 'iphone', 'samsungphone' },
}

Config.Tablet = {
    Items = { 'tablet' },
}

-- Show the in-game clock on the devices instead of real time
Config.UseGameTime = true

-- ── Calls ──────────────────────────────────────────────────────────────────
Config.Calls = {
    RingSeconds = 30, -- unanswered calls end as missed after this
    -- Voice: calls use pma-voice call channels when pma-voice is running. Without it, calls connect
    -- in the phone but there is no audio.
}

-- ── Messages ───────────────────────────────────────────────────────────────
Config.Messages = {
    MaxLength = 500,
    History = 200, -- most recent texts loaded per phone
}

-- ── Bank ───────────────────────────────────────────────────────────────────
Config.Bank = {
    MaxTransfer = 1000000,
    HistoryLength = 50,
}

-- ── Jobs ───────────────────────────────────────────────────────────────────
-- Jobs anyone can take from the Jobs app (job name = grade). Other jobs are hired by their boss.
Config.Jobs = {
    SelfService = {
        unemployed = 0,
        taxi = 0,
        tow = 0,
        trucker = 0,
        garbage = 0,
        bus = 0,
    },
}

-- ── Social apps ────────────────────────────────────────────────────────────
Config.Social = {
    PostCooldown = 30,     -- seconds between posts per character, per app
    CommentCooldown = 5,
    MaxPostLength = 500,
    FeedLength = 50,
    -- Weazel News: only these jobs can publish stories (everyone can read)
    WeazelJobs = { reporter = true },
    -- LifeInvader ads cost this much from the bank (0 = free)
    LifeInvaderPrice = 50,
}

-- InstaPic verified badge. Give players the ACE below for a permanent badge, or let staff with the
-- grant ACE use /instaverify [id] and /instaunverify [id] (stored per character).
Config.InstaPic = {
    VerifiedAce = 'vanta.phone.verified',
    VerifyGrantAce = 'vanta.phone.verify',
}

-- ── Camera ─────────────────────────────────────────────────────────────────
-- Photos are taken with screenshot-basic and uploaded to FiveManage by the server, so the API key never
-- reaches players. Set it in server.cfg (not setr):
--   set FIVEMANAGE_MEDIA_API_KEY "your-key"
-- Without screenshot-basic or a key, the Camera app says it isn't set up. Images can also be linked by URL.
Config.Camera = {
    UploadUrl = 'https://api.fivemanage.com/api/image',
    ApiKeyConvar = 'FIVEMANAGE_MEDIA_API_KEY',
    Cooldown = 5, -- seconds between photos
}

-- Images in posts and avatars must come from these hosts (photos from the Camera always pass)
Config.ImageHosts = {
    'r2.fivemanage.com', 'api.fivemanage.com', 'i.imgur.com', 'imgur.com', 'cdn.discordapp.com',
    'media.discordapp.net', 'images.unsplash.com',
}

-- ── Storage limits ─────────────────────────────────────────────────────────
Config.Storage = {
    MaxKeys = 120,          -- saved app-data keys per character
    MaxValueBytes = 65536,  -- per key (notes, calendar, contacts...)
}
