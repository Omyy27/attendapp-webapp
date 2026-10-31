-- De quién es invitada cada invitación: 'bride' (novia) o 'groom' (novio).
-- Con lugar sorpresa activo, los invitados del novio ven directo el lugar real
-- (reveal_*) y no la dirección pública. NULL = novia (comportamiento original).
ALTER TABLE guest_groups
  ADD COLUMN IF NOT EXISTS side TEXT CHECK (side IN ('bride', 'groom'));
