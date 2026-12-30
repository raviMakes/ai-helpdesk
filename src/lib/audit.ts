import prisma from "./db";

/**
 * Log an action in the Audit Log database table
 */
export async function logAction(
  userId: string | null,
  action: string,
  details: Record<string, unknown>
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        details: JSON.stringify(details),
      },
    });
  } catch (error) {
    console.error("[Audit Log Error] Failed to write audit log:", error);
  }
}
