-- Migración: Agregar columna archived_at a net_worth_entries
-- Fecha: 2026-11-25
-- Descripción: Permite archivar entradas de patrimonio sin borrarlas

ALTER TABLE net_worth_entries
ADD COLUMN IF NOT EXISTS archived_at timestamp;

-- Las entradas archivadas no se contarán en el patrimonio total
-- pero se conservarán para consulta futura
