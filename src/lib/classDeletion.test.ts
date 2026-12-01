import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc },
}));

import { deleteClassSafely } from "@/lib/classDeletion";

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
});