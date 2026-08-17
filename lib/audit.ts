import type { SupabaseClient } from "@supabase/supabase-js";

type AuditParams = {
  supabase: SupabaseClient;
  houseId: string;
  userId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  description: string;
  metadata?: Record<string, unknown> | null;
};

export async function writeAuditLog({
  supabase,
  houseId,
  userId,
  action,
  entityType,
  entityId = null,
  description,
  metadata = null,
}: AuditParams) {
  const { error } = await supabase
    .from("audit_logs")
    .insert({
      house_id: houseId,
      user_id: userId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      description,
      metadata,
    });

  if (error) {
    console.error(
      "Audit log insert failed:",
      error.message
    );
  }
}