-- ==============================================================================
-- MIGRATION: PADRÃO CARTORIAL E GOVERNANÇA DAS ATAS AVIVA
-- Adiciona numeração sequencial por ano, status (rascunho/lavrada) e hash SHA-256.
-- ==============================================================================

ALTER TABLE public.atas
  ADD COLUMN IF NOT EXISTS numero_ata INTEGER,
  ADD COLUMN IF NOT EXISTS ano_ata INTEGER,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'lavrada')),
  ADD COLUMN IF NOT EXISTS hash_integridade TEXT,
  ADD COLUMN IF NOT EXISTS lavrada_em TIMESTAMP WITH TIME ZONE;

CREATE INDEX IF NOT EXISTS idx_atas_church_ano_numero
  ON public.atas (church_id, ano_ata, numero_ata);

