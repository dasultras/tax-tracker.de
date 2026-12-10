UPDATE `entries` SET `payload` = json_remove(`payload`, '$.von', '$.bis', '$.tage') WHERE `kind` = 'n.wege';
--> statement-breakpoint
UPDATE `entries` SET `payload` = json_remove(`payload`, '$.tage') WHERE `kind` = 'n.homeoffice';
