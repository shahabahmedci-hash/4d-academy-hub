import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc },
}));

import { deleteClassSafely } from "@/lib/classDeletion";

const migrationDirectory = resolve(process.cwd(), "supabase/migrations");
const latestDeleteMigration = readdirSync(migrationDirectory)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .reverse()
  .map((file) => readFileSync(resolve(migrationDirectory, file), "utf8"))
  .find((sql) => sql.includes("CREATE OR REPLACE FUNCTION public.delete_class_safely"));
const deleteFunctionSql = latestDeleteMigration?.match(
  /CREATE OR REPLACE FUNCTION public\.delete_class_safely[\s\S]*?\n\$\$;/,
)?.[0] ?? "";

const classId = "00000000-0000-0000-0000-000000000001";

describe("deleteClassSafely", () => {
  beforeEach(() => rpc.mockReset());

  it("uses the guarded database action for the selected class", async () => {
    rpc.mockResolvedValue({ error: null });

    await deleteClassSafely(classId);

    expect(rpc).toHaveBeenCalledWith("delete_class_safely", { _class_id: classId });
  });

  it("keeps database safety reasons visible to the caller", async () => {
    const refusal = new Error("This class has past scheduled sessions.");
    rpc.mockResolvedValue({ error: refusal });

    await expect(deleteClassSafely(classId)).rejects.toBe(refusal);
  });

  it("does not mistake a schedule period alone for past class history", () => {
    expect(deleteFunctionSql).not.toMatch(/FROM\s+public\.class_schedules/i);
    expect(deleteFunctionSql).toMatch(/FROM\s+public\.class_sessions[\s\S]*session_date\s*<\s*CURRENT_DATE/i);
  });

  it("continues protecting attendance and assignments from deletion", () => {
    expect(deleteFunctionSql).toMatch(/FROM\s+public\.attendance/i);
    expect(deleteFunctionSql).toMatch(/FROM\s+public\.teacher_attendance/i);
    expect(deleteFunctionSql).toMatch(/FROM\s+public\.assignments/i);
  });
});