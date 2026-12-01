import { supabase } from "@/integrations/supabase/client";

export async function deleteClassSafely(classId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_class_safely", { _class_id: classId });
  if (error) throw error;
}