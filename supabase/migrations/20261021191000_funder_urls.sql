-- Issue #503: each funder's public website and optional RSS/Atom feed, read later by the daily watch. http(s) only.
ALTER TABLE funder ADD COLUMN website_url text CHECK (website_url ~ '^https?://' AND length(website_url) <= 500);
ALTER TABLE funder ADD COLUMN rss_url text CHECK (rss_url ~ '^https?://' AND length(rss_url) <= 500);
