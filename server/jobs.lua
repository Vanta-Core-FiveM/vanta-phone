-- Jobs app: the character's job and duty, and the jobs anyone can take (Config.Jobs.SelfService).

local function jobInfo(Player)
    local job = Player.PlayerData.job or {}
    return {
        name = job.name,
        label = job.label,
        grade = job.grade and (job.grade.name or job.grade.level) or nil,
        level = job.grade and job.grade.level or 0,
        payment = job.grade and job.grade.payment or 0,
        onduty = job.onduty == true,
        isboss = job.isboss == true,
        type = job.type,
    }
end

local function openJobs(current)
    local list = {}
    for name, grade in pairs(Config.Jobs.SelfService) do
        local job = Core.Shared.Jobs[name]
        if job and name ~= current then
            local g = job.grades and (job.grades[tostring(grade)] or job.grades[grade]) or {}
            list[#list + 1] = { name = name, label = job.label or name, pay = g.payment or 0 }
        end
    end
    table.sort(list, function(a, b) return a.label < b.label end)
    return list
end

Phone.Callback('jobsLoad', function(_, Player)
    return { current = jobInfo(Player), open = openJobs(Player.PlayerData.job and Player.PlayerData.job.name) }
end)

Phone.Callback('jobsDuty', function(src, Player)
    if not Phone.RateLimit(src, 'duty', 3) then return nil end
    local onDuty = not (Player.PlayerData.job and Player.PlayerData.job.onduty)
    Player.Functions.SetJobDuty(onDuty)
    TriggerClientEvent('Vanta:Client:SetDuty', src, onDuty)
    return jobInfo(Player)
end)

Phone.Callback('jobsTake', function(src, Player, data)
    local name = type(data.name) == 'string' and data.name or ''
    local grade = Config.Jobs.SelfService[name]
    if grade == nil or not Core.Shared.Jobs[name] then return nil end
    if not Phone.RateLimit(src, 'takejob', 10) then return nil end
    Player.Functions.SetJob(name, tostring(grade))
    return { current = jobInfo(Player), open = openJobs(name) }
end)
