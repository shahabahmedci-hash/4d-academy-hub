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
const cleanupStart = deleteFunctionSql.indexOf("DELETE FROM public.class_enrollments");
const deletionGuardsSql = cleanupStart >= 0 ? deleteFunctionSql.slice(0, cleanupStart) : "";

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

  it("allows generated past sessions when no protected attendance exists", () => {
    expect(deletionGuardsSql).not.toMatch(/class_sessions|class_schedules|schedule_exceptions/i);
    expect(deleteFunctionSql).toContain("DELETE FROM public.class_sessions");
  });

  it("allows past exceptions and timetable history to be cleaned up", () => {
    expect(deletionGuardsSql).not.toMatch(/schedule_exceptions|class_schedules/i);
    expect(deleteFunctionSql).toContain("DELETE FROM public.schedule_exceptions");
    expect(deleteFunctionSql).toContain("DELETE FROM public.class_schedules");
  });

  it("blocks deletion when student or teacher attendance exists", () => {
    expect(deletionGuardsSql).toMatch(/FROM public\.attendance/);
    expect(deletionGuardsSql).toMatch(/student attendance records exist/);
    expect(deletionGuardsSql).toMatch(/FROM public\.teacher_attendance/);
    expect(deletionGuardsSql).toMatch(/teacher attendance records exist/);
  });

  it("blocks assignments and leaves other protected foreign-key records intact", () => {
    expect(deletionGuardsSql).toMatch(/FROM public\.assignments/);
    expect(deletionGuardsSql).toMatch(/assignments are linked to it/);
    expect(deleteFunctionSql).toMatch(/foreign_key_violation/);
    expect(deleteFunctionSql).not.toMatch(/DELETE FROM public\.(attendance|teacher_attendance|assignments|assignment_submissions)/);
  });

  it("keeps cleanup in one failing RPC operation so errors roll back all changes", () => {
    const cleanupStatements = [
      "DELETE FROM public.class_enrollments",
      "DELETE FROM public.teacher_classes",
      "DELETE FROM public.schedule_exceptions",
      "DELETE FROM public.class_schedules",
      "DELETE FROM public.class_sessions",
      "DELETE FROM public.classes",
    ].map((statement) => deleteFunctionSql.indexOf(statement));

    expect(cleanupStatements.every((index) => index >= 0)).toBe(true);
    expect(cleanupStatements).toEqual([...cleanupStatements].sort((a, b) => a - b));
    expect(deleteFunctionSql).toMatch(/RAISE EXCEPTION USING/);
    expect(deleteFunctionSql).not.toMatch(/\bCOMMIT\b|\bROLLBACK\b/i);
  });
});