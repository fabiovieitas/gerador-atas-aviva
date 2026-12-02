-- ==============================================================================
-- MIGRATION: CENTRALIZAÇÃO DE CONFIGURAÇÕES INSTITUCIONAIS NA TABELA CHURCHES
-- Permite que CNPJ, endereço e cargos titulares padrão fiquem sincronizados na nuvem
-- para todos os secretários da Igreja Evangélica AVIVA.
-- ==============================================================================

ALTER TABLE public.churches
  ADD COLUMN IF NOT EXISTS cnpj TEXT,
  ADD COLUMN IF NOT EXISTS endereco TEXT,
  ADD COLUMN IF NOT EXISTS titulo_dirigente_padrao TEXT DEFAULT 'Presbítero',
  ADD COLUMN IF NOT EXISTS dirigente_padrao TEXT,
  ADD COLUMN IF NOT EXISTS secretario_padrao TEXT,
  ADD COLUMN IF NOT EXISTS tesoureiro_padrao TEXT;

-- Permite que Administradores atualizem as configurações da sua própria unidade (e Master de todas)
DROP POLICY IF EXISTS "Churches: update admin unidade" ON public.churches;
CREATE POLICY "Churches: update admin unidade"
ON public.churches
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'master')
  OR (
    public.has_role(auth.uid(), 'admin')
    AND id = public.get_user_church_id(auth.uid())
  )
)
WITH CHECK (
  public.has_role(auth.uid(), 'master')
  OR (
    public.has_role(auth.uid(), 'admin')
    AND id = public.get_user_church_id(auth.uid())
  )
);

