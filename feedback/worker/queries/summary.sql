SELECT screen_resolution, count(*) AS bug_reports FROM feedback WHERE reason IN ('bug', 'broken') AND screen_resolution IS NOT NULL GROUP BY screen_resolution ORDER BY bug_reports DESC;
SELECT source, reason, count(*) AS responses FROM feedback GROUP BY source, reason ORDER BY responses DESC;
SELECT extension_version, count(*) AS responses FROM feedback GROUP BY extension_version;
SELECT substr(received_at, 1, 10) AS day, count(*) AS responses FROM feedback GROUP BY day ORDER BY day DESC;
SELECT locale, count(*) AS responses FROM feedback GROUP BY locale ORDER BY responses DESC;
