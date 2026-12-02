-- App-wide announcements: a null churchId means the announcement is shown to every church.
ALTER TABLE "announcements" ALTER COLUMN "churchId" DROP NOT NULL;
