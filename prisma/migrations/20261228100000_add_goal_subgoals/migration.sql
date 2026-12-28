-- AlterTable
ALTER TABLE "Goal" ADD COLUMN     "subgoals" JSONB NOT NULL DEFAULT '[]';
