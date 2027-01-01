/** Add this to what is read about a person in an admin answer, then pass the answer through `real`. */
export const LEFT = { left: { select: { name: true, email: true, phone: true, leftAt: true } } } as const;
type Left = { name: string; email: string; phone: string; leftAt: Date };

/** For admins only: puts back who someone was before they deleted their account. Everyone else sees "Deleted account". */
export function real<T>(value: T): T {
  if (Array.isArray(value)) return value.map(real) as T;
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  const { left, ...rest } = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === 'left' ? v : real(v)])) as { left?: Left | null };
  if (!left) return rest as T;
  return { ...rest, leftAt: left.leftAt, name: `${left.name} (deleted)`, ...('email' in rest && { email: left.email }), ...('phone' in rest && { phone: left.phone }) } as T;
}
