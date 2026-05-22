/**
 * Non-PII column list for the `orders` table.
 *
 * customer_name, customer_address, and tracking_number are restricted at the
 * database level (column-level REVOKE) so most roles cannot SELECT them.
 * Use this list with `.select(ORDER_COLS_BASE)` whenever you do not need PII.
 *
 * If a screen genuinely needs PII (admin / order_noting only), call
 * supabase.rpc('get_order_pii', { _order_id }) to fetch it.
 */
export const ORDER_COLS_BASE =
  "id, order_no, original_order_no, suffix, product_name, size, customisation, " +
  "execution, pod, current_status, priority, sla_deadline, sla_status, " +
  "order_date, imported_at, imported_by, vendor_id, style_id, sub_category_id, " +
  "tailor_price, worker_assigned, qr_code, hold_active, status_changed_at, " +
  "qc_attempts, alteration_attempts, shipped_date, shipped_by, carrier, notes, " +
  "created_at, updated_at";

export const ORDER_COLS_WITH_VENDOR = `${ORDER_COLS_BASE}, vendors(name, prefix, sla_days)`;
