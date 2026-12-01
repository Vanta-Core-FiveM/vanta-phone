-- vanta-phone tables. Created on start by vanta-core's ExecuteSqlFile; existing tables are left alone.

-- Per-character app data (notes, calendar, contacts, settings, home layout...), one row per key
CREATE TABLE IF NOT EXISTS `phone_kv` (
    `citizenid` VARCHAR(50) NOT NULL,
    `k` VARCHAR(80) NOT NULL,
    `v` MEDIUMTEXT NOT NULL,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`citizenid`, `k`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Text messages between phone numbers
CREATE TABLE IF NOT EXISTS `phone_texts` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `sender` VARCHAR(20) NOT NULL,
    `receiver` VARCHAR(20) NOT NULL,
    `body` TEXT NOT NULL,
    `is_read` TINYINT(1) NOT NULL DEFAULT 0,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `sender` (`sender`, `created_at`),
    KEY `receiver` (`receiver`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Call history
CREATE TABLE IF NOT EXISTS `phone_calls` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `caller` VARCHAR(20) NOT NULL,
    `callee` VARCHAR(20) NOT NULL,
    `status` VARCHAR(12) NOT NULL, -- answered, missed, declined, busy, unavailable
    `duration` INT UNSIGNED NOT NULL DEFAULT 0, -- seconds
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `caller` (`caller`, `created_at`),
    KEY `callee` (`callee`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Bank activity shown in the Bank app (every change to a character's bank balance)
CREATE TABLE IF NOT EXISTS `phone_bank_log` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `citizenid` VARCHAR(50) NOT NULL,
    `label` VARCHAR(120) NOT NULL,
    `amount` BIGINT NOT NULL,
    `balance` BIGINT NOT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `citizenid` (`citizenid`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Posts for the social apps (lifeinvader, bleeter, weazel, instapic)
CREATE TABLE IF NOT EXISTS `phone_posts` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `app` VARCHAR(20) NOT NULL,
    `citizenid` VARCHAR(50) NOT NULL,
    `author` VARCHAR(60) NOT NULL,
    `body` TEXT NOT NULL,
    `image` VARCHAR(512) DEFAULT NULL,
    `likes` INT UNSIGNED NOT NULL DEFAULT 0,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `app` (`app`, `created_at`),
    KEY `citizenid` (`citizenid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `phone_post_likes` (
    `post_id` INT UNSIGNED NOT NULL,
    `citizenid` VARCHAR(50) NOT NULL,
    PRIMARY KEY (`post_id`, `citizenid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `phone_post_comments` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `post_id` INT UNSIGNED NOT NULL,
    `citizenid` VARCHAR(50) NOT NULL,
    `author` VARCHAR(60) NOT NULL,
    `body` VARCHAR(500) NOT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `post_id` (`post_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Social profiles: InstaPic username, avatar and verified badge
CREATE TABLE IF NOT EXISTS `phone_profiles` (
    `citizenid` VARCHAR(50) NOT NULL,
    `username` VARCHAR(30) NOT NULL,
    `avatar` VARCHAR(512) DEFAULT NULL,
    `verified` TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (`citizenid`),
    UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
