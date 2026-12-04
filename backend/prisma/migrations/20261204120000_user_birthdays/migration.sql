-- Member birthdays: date of birth and the complete-your-profile "remind me later" snooze
-- AlterTable
ALTER TABLE "users" ADD COLUMN     "birthDate" DATE,
ADD COLUMN     "birthdayPromptSnoozedUntil" TIMESTAMP(3);
