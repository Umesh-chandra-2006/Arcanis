CREATE TABLE `p0_battles` (
	`id` varchar(36) NOT NULL,
	`human_id` int NOT NULL,
	`human_snapshot_id` varchar(36),
	`opponent_snapshot_id` varchar(36),
	`opponent_user_id` int,
	`opponent_type` enum('profile','system_bot') NOT NULL,
	`mode` enum('brawl','training') NOT NULL DEFAULT 'brawl',
	`terrain` varchar(32) NOT NULL,
	`seed` int NOT NULL,
	`status` enum('active','finished') NOT NULL DEFAULT 'active',
	`winner` enum('human','opponent','draw'),
	`session` json NOT NULL,
	`version` int NOT NULL DEFAULT 0,
	`turns_played` int NOT NULL DEFAULT 0,
	`turn_log` json,
	`will_band_events` json,
	`human_casts` json,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`ended_at` timestamp,
	CONSTRAINT `p0_battles_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `p0_decks` (
	`user_id` int NOT NULL,
	`spell_ids` json NOT NULL,
	`avatar` varchar(24) NOT NULL,
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `p0_decks_user_id` PRIMARY KEY(`user_id`)
);
--> statement-breakpoint
CREATE TABLE `p0_minigame_results` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`element_group` varchar(16) NOT NULL,
	`accuracy` double NOT NULL,
	`battle_id` varchar(36),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `p0_minigame_results_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `p0_notifications` (
	`id` varchar(36) NOT NULL,
	`user_id` int NOT NULL,
	`kind` varchar(32) NOT NULL,
	`payload` json NOT NULL,
	`read_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `p0_notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `p0_profile_snapshots` (
	`id` varchar(36) NOT NULL,
	`user_id` int NOT NULL,
	`deck` json NOT NULL,
	`avatar` varchar(24) NOT NULL,
	`strength_band` int NOT NULL,
	`aggression` double NOT NULL DEFAULT 0.5,
	`risk_tolerance` double NOT NULL DEFAULT 0.5,
	`resource_discipline` double NOT NULL DEFAULT 0.5,
	`sample_size` int NOT NULL DEFAULT 0,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `p0_profile_snapshots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `p0_battles_human_idx` ON `p0_battles` (`human_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `p0_battles_opponent_idx` ON `p0_battles` (`opponent_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `p0_minigame_results_user_idx` ON `p0_minigame_results` (`user_id`,`element_group`,`created_at`);--> statement-breakpoint
CREATE INDEX `p0_minigame_results_group_idx` ON `p0_minigame_results` (`element_group`,`created_at`);--> statement-breakpoint
CREATE INDEX `p0_notifications_user_idx` ON `p0_notifications` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `p0_profile_snapshots_pool_idx` ON `p0_profile_snapshots` (`is_active`,`strength_band`);--> statement-breakpoint
CREATE INDEX `p0_profile_snapshots_user_idx` ON `p0_profile_snapshots` (`user_id`,`is_active`);