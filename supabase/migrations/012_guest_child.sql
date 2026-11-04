-- Invitados que son niños: siguen en la lista (cupos y control de ingreso) pero no
-- se les envía invitación; van con sus padres.
ALTER TABLE guests ADD COLUMN IF NOT EXISTS is_child BOOLEAN NOT NULL DEFAULT false;
