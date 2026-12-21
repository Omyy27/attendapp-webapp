-- El historial y los "Rechazados" muestran los escaneos de todos los celulares de la
-- boda. Antes cada quien solo podía leer los suyos.
DROP POLICY IF EXISTS "Organizers can view scan logs" ON scan_logs;

CREATE POLICY "Organizers can view scan logs" ON scan_logs
  FOR SELECT USING (
    group_id IN (
      SELECT gg.id FROM guest_groups gg
      JOIN organizers o ON o.wedding_id = gg.wedding_id
      WHERE o.user_id = auth.uid()
    )
  );
