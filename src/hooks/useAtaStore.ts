import { useState, useCallback, useEffect } from 'react';
import { useLocalStorage } from './useLocalStorage';
import type { Membro, AtaFormData, AtaHistorico, DadosFinanceiros, Deliberacao } from '@/types/ata';
import { valorPorExtenso, numeroPorExtenso } from '@/lib/extenso';
import { useAuth } from './useAuth';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

const emptyMes = (): DadosFinanceiros => ({
  nome: '', ano: new Date().getFullYear().toString(),
  caixaInicial: '', entradas: '', saidas: '', caixaFinal: '',
});

const cleanUrls = (val: unknown): string[] => {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.startsWith('{') && val.endsWith('}')) {
    const inner = val.slice(1, -1).trim();
    return inner ? inner.split(',').map(s => s.trim().replace(/^"|"$/g, '')) : [];
  }
  return [];
};

const initialFormData: AtaFormData = {
  dataReuniao: new Date().toLocaleDateString('en-CA'), tipoAssembleia: 'Ordinária',
  horaInicio: '', horaTermino: '',
  semQuorum: false, horaSegundaChamada: '',
  tituloDirigente: 'Presbítero',
  pastorDirigente: '', localReuniao: '', assuntosPrincipais: '',
  palavraInicial: '', hinoHarpa: '',
  aprovacaoAtaAnterior: 'unanimidade',
  ressalvaMembro: '', ressalvaMotivos: '', ressalvaEsclarecimentos: '',
  ressalvaPosicaoFinal: 'manteve',
  tesoureira: '', relatorioMultiplosMeses: false, descricaoPeriodo: '',
  mes1: emptyMes(), mes2: emptyMes(), incluirMes2: false,
  aprovadorConselhoFiscal: '', aprovacaoFinanceira: true,
  deliberacoes: [], nomeSecretario: '',
  fotosAssinaturaUrls: [],
  tags: [],
};

export function useAtaStore() {
  const [membros, setMembros] = useState<Membro[]>([]);
  const [historico, setHistorico] = useState<AtaHistorico[]>([]);
  const [formData, setFormData] = useState<AtaFormData>(initialFormData);
  const [membrosPresentes, setMembrosPresentes] = useState<string[]>([]);
  const { profile, user, loading: authLoading, isAdmin, isMaster } = useAuth();
  const [ataGerada, setAtaGerada] = useState('');
  const [defaults, setDefaults] = useLocalStorage<Record<string, string>>('ataDefaults', {});
  const [selectedChurchId, setSelectedChurchId] = useState<string | null>(null);
  const [churches, setChurches] = useState<{id: string, nome: string}[]>([]);
  const [churchInfo, setChurchInfo] = useState<{
    id?: string,
    nome: string, 
    cidade: string, 
    estado: string, 
    logo_url?: string,
    estatuto_texto?: string,
    regimento_texto?: string,
    estatuto_pdf_url?: string,
    regimento_pdf_url?: string,
    gemini_api_key?: string,
    cnpj?: string,
    endereco?: string,
    titulo_dirigente_padrao?: string,
    dirigente_padrao?: string,
    secretario_padrao?: string,
    tesoureiro_padrao?: string
  } | null>(null);
  const [churchError, setChurchError] = useState<string | null>(null);
  const [currentAtaId, setCurrentAtaId] = useState<string | number | null>(null);
  const [originalAtaData, setOriginalAtaData] = useState<AtaHistorico | null>(null);
  const [presenceSessionId, setPresenceSessionId] = useState<string | null>(null);

  const logAudit = useCallback(async (action: string, details: string, tableName?: string, recordId?: string, oldData?: unknown, newData?: unknown) => {
    if (!user || !profile?.church_id) return;
    try {
      await supabase.from('audit_logs').insert({
        user_id: user.id,
        church_id: profile.church_id,
        action,
        details,
        table_name: tableName,
        record_id: recordId,
        old_data: oldData as Record<string, unknown>,
        new_data: newData as Record<string, unknown>
      });
    } catch (err) {
      console.error('Erro ao gravar log de auditoria:', err);
    }
  }, [user, profile]);

  useEffect(() => {
    if (authLoading) return;
    if (profile?.church_id && !selectedChurchId) {
      setSelectedChurchId(profile.church_id);
    }
  }, [profile?.church_id, selectedChurchId, authLoading]);

  useEffect(() => {
    const fetchNuvem = async () => {
      try {
        if (authLoading || !user) return;

        const isAdminOrMaster = isAdmin || isMaster;

        if (isAdminOrMaster) {
          const { data: cData } = await supabase.from('churches').select('id, nome').order('nome');
          if (cData) setChurches(cData);
        }

        const idToFetch = isAdminOrMaster ? (selectedChurchId || 'all') : profile?.church_id;

        if (idToFetch && idToFetch !== 'all') {
          const { data: churchData } = await supabase
            .from('churches')
            .select('*')
            .eq('id', idToFetch)
            .maybeSingle();

          if (churchData) {
            if (!churchData.estatuto_texto || !churchData.regimento_texto) {
              const { data: globalLegal } = await supabase
                .from('churches')
                .select('estatuto_texto, regimento_texto, estatuto_pdf_url, regimento_pdf_url')
                .not('estatuto_texto', 'is', null)
                .limit(1)
                .maybeSingle();
              
              if (globalLegal) {
                churchData.estatuto_texto = churchData.estatuto_texto || globalLegal.estatuto_texto;
                churchData.regimento_texto = churchData.regimento_texto || globalLegal.regimento_texto;
                churchData.estatuto_pdf_url = churchData.estatuto_pdf_url || globalLegal.estatuto_pdf_url;
                churchData.regimento_pdf_url = churchData.regimento_pdf_url || globalLegal.regimento_pdf_url;
              }
            }
            const ext = churchData as unknown as Record<string, string | null | undefined>;
            setChurchInfo(churchData as unknown as NonNullable<typeof churchInfo>);
            if (
              ext.cnpj || ext.endereco || ext.titulo_dirigente_padrao ||
              ext.dirigente_padrao || ext.secretario_padrao || ext.tesoureiro_padrao
            ) {
              setDefaults(prev => ({
                ...prev,
                ...(ext.cnpj ? { cnpj: ext.cnpj } : {}),
                ...(ext.endereco ? { localReuniao: ext.endereco } : {}),
                ...(ext.titulo_dirigente_padrao ? { tituloDirigente: ext.titulo_dirigente_padrao } : {}),
                ...(ext.dirigente_padrao ? { pastorDirigente: ext.dirigente_padrao } : {}),
                ...(ext.secretario_padrao ? { nomeSecretario: ext.secretario_padrao } : {}),
                ...(ext.tesoureiro_padrao ? { tesoureira: ext.tesoureiro_padrao } : {}),
              }));
            }
            setChurchError(null);
          } else {
            console.warn("Church not found or no access:", idToFetch);
            setChurchInfo(null);
          }
        } else {
          const { data: globalLegal } = await supabase
            .from('churches')
            .select('nome, estatuto_texto, regimento_texto, estatuto_pdf_url, regimento_pdf_url, gemini_api_key')
            .not('estatuto_texto', 'is', null)
            .limit(1)
            .maybeSingle();

          setChurchInfo({
            nome: isAdminOrMaster ? "Todas as Unidades" : (globalLegal?.nome || "Igreja AVIVA"),
            cidade: "",
            estado: "",
            estatuto_texto: globalLegal?.estatuto_texto || "",
            regimento_texto: globalLegal?.regimento_texto || "",
            estatuto_pdf_url: globalLegal?.estatuto_pdf_url || "",
            regimento_pdf_url: globalLegal?.regimento_pdf_url || "",
            gemini_api_key: globalLegal?.gemini_api_key || ""
          });
        }

        const finalId = (idToFetch && idToFetch !== 'all') ? idToFetch : null;
        
        const mQuery = supabase.from('membros').select('*').order('nome');
        const { data: mData } = await (finalId ? mQuery.eq('church_id', finalId) : mQuery);
        if (mData) {
          setMembros(mData.map(m => ({ 
            id: m.id,
            nome: m.nome, 
            cargo: m.cargo || '', 
            genero: m.genero as 'masculino' | 'feminino',
            ativo: m.ativo === false ? false : true,
            created_at: m.created_at
          })));
        }

        const hQuery = supabase
          .from('atas')
          .select('*, creator:profiles!atas_created_by_fkey(nome), editor:profiles!atas_updated_by_fkey(nome)')
          .order('created_at', { ascending: false });
        const { data: hData } = await (finalId ? hQuery.eq('church_id', finalId) : hQuery);
        if (hData) {
          setHistorico(hData.map(h => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const dadosJson = h.dados_json as any;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const rawH = h as any;
            return {
              id: h.id,
              titulo: h.titulo,
              data: dadosJson?.dataReuniao || '',
              tipo: dadosJson?.tipoAssembleia || '',
              dados: dadosJson,
              membrosPresentes: dadosJson?.membrosPresentes || [],
              ataTexto: h.conteudo || '',
              geradoEm: h.created_at,
              fotosAssinaturaUrls: dadosJson?.fotosAssinaturaUrls || (h.foto_assinatura_url ? [h.foto_assinatura_url] : []),
              tags: dadosJson?.tags || h.tags || [],
              criadoPor: rawH.creator?.nome || 'Sistema',
              editadoPor: rawH.editor?.nome || null
            };
          }));
        }
      } catch (err) {
        console.error("Critical error in AtaStore:", err);
      }
    };
    fetchNuvem();
  }, [selectedChurchId, profile, user, authLoading, isAdmin, isMaster]);

  useEffect(() => {
    if (!presenceSessionId) return;

    supabase
      .from('assembly_sessions')
      .select('fotos_assinatura_urls')
      .eq('id', presenceSessionId)
      .single()
      .then(({ data }) => {
        if (data) {
          setFormData(prev => ({
            ...prev,
            fotosAssinaturaUrls: cleanUrls(data.fotos_assinatura_urls)
          }));
        }
      });

    const presenceChannel = supabase
      .channel(`global-presenca-${presenceSessionId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "assembly_attendance",
      }, (payload) => {
        if (payload.eventType === 'INSERT' && payload.new.session_id === presenceSessionId) {
          const novoNome = payload.new.membro_nome;
          setMembrosPresentes(prev => prev.includes(novoNome) ? prev : [...prev, novoNome]);
          return;
        }

        if (payload.eventType === 'DELETE') {
          supabase
            .from("assembly_attendance")
            .select("membro_nome")
            .eq("session_id", presenceSessionId)
            .then(({ data }) => {
              if (data) setMembrosPresentes(data.map(d => d.membro_nome));
            });
        }
      })
      .subscribe();

    const sessionChannel = supabase
      .channel(`global-sessao-${presenceSessionId}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "assembly_sessions",
        filter: `id=eq.${presenceSessionId}`,
      }, (payload) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const updatedSession = payload.new as any;
        if (updatedSession) {
          setFormData(prev => ({
            ...prev,
            fotosAssinaturaUrls: cleanUrls(updatedSession.fotos_assinatura_urls)
          }));
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(presenceChannel);
      supabase.removeChannel(sessionChannel);
    };
  }, [presenceSessionId]);

  const updateField = useCallback(<K extends keyof AtaFormData>(field: K, value: AtaFormData[K]) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  }, []);

  const updateMes = useCallback((mes: 'mes1' | 'mes2', field: keyof DadosFinanceiros, value: string) => {
    setFormData(prev => {
      const updated = { ...prev[mes], [field]: value };
      if (['caixaInicial', 'entradas', 'saidas'].includes(field)) {
        const parse = (v: string) => {
          if (!v) return 0;
          const cleaned = v.replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.');
          const n = parseFloat(cleaned);
          return isNaN(n) ? 0 : n;
        };
        const final = parse(updated.caixaInicial) + parse(updated.entradas) - parse(updated.saidas);
        updated.caixaFinal = `R$ ${final.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
      }
      return { ...prev, [mes]: updated };
    });
  }, []);

  const addDeliberacao = useCallback(() => {
    setFormData(prev => ({
      ...prev,
      deliberacoes: [...prev.deliberacoes, { id: Date.now().toString(), texto: '' }],
    }));
  }, []);

  const updateDeliberacao = useCallback((id: string, updates: Partial<Deliberacao>) => {
    setFormData(prev => ({
      ...prev,
      deliberacoes: prev.deliberacoes.map(d => d.id === id ? { ...d, ...updates } : d),
    }));
  }, []);

  const removeDeliberacao = useCallback((id: string) => {
    setFormData(prev => ({
      ...prev,
      deliberacoes: prev.deliberacoes.filter(d => d.id !== id),
    }));
  }, []);

  const addMembro = useCallback(async (membro: Membro) => {
    if (!profile?.church_id) return;
    
    try {
      const { data, error } = await supabase.from('membros').insert({
        nome: membro.nome, 
        cargo: membro.cargo, 
        genero: membro.genero, 
        ativo: membro.ativo,
        church_id: profile.church_id
      }).select().single();

      if (error) throw error;
      
      if (data) {
        setMembros(prev => [...prev, { ...membro, id: data.id }]);
        logAudit('CRIOU_MEMBRO', `Adicionou o membro ${membro.nome}`, 'membros', data.id, null, membro);
        toast.success("Membro adicionado com sucesso!");
      }
    } catch (err) {
      console.error(err);
      toast.error("Erro ao adicionar membro no banco de dados.");
    }
  }, [profile, logAudit]);

  const removeMembro = useCallback(async (index: number) => {
    const membro = membros[index];
    if (!membro) return;

    try {
      if (membro.id) {
        const { error } = await supabase.from('membros').delete().eq('id', membro.id);
        if (error) throw error;
      } else {
        await supabase.from('membros').delete().eq('church_id', profile?.church_id).eq('nome', membro.nome);
      }
      
      setMembros(prev => prev.filter((_, i) => i !== index));
      logAudit('REMOVEU_MEMBRO', `Removeu o membro ${membro.nome}`, 'membros', membro.id, membro, null);
      toast.success("Membro removido.");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao remover membro.");
    }
  }, [membros, profile, logAudit]);

  const updateMembro = useCallback(async (index: number, membro: Membro) => {
    const membroAntigo = membros[index];
    if (!membroAntigo || !profile?.church_id) return;

    try {
      const payload = { 
        nome: membro.nome, 
        cargo: membro.cargo, 
        genero: membro.genero,
        ativo: membro.ativo 
      };

      if (membroAntigo.id) {
        const { error } = await supabase.from('membros').update(payload).eq('id', membroAntigo.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('membros').update(payload).eq('church_id', profile.church_id).eq('nome', membroAntigo.nome);
        if (error) throw error;
      }

      setMembros(prev => prev.map((m, i) => i === index ? { ...membro, id: membroAntigo.id } : m));
      logAudit('EDITOU_MEMBRO', `Editou o membro ${membroAntigo.nome}`, 'membros', membroAntigo.id, membroAntigo, membro);
      toast.success("Membro atualizado!");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao atualizar membro.");
    }
  }, [membros, profile, logAudit]);

  const togglePresenca = useCallback((nome: string) => {
    setMembrosPresentes(prev =>
      prev.includes(nome) ? prev.filter(n => n !== nome) : [...prev, nome]
    );
  }, []);

  const carregarDePauta = useCallback((pauta: { data_prevista?: string; local_sugerido?: string; titulo?: string; itens?: string[] }) => {
    const novasDeliberacoes: Deliberacao[] = (pauta.itens || [])
      .filter(item => item && item.trim() !== '')
      .map((item, idx) => ({
        id: `${Date.now()}-${idx}`,
        texto: item
      }));

    setFormData({
      ...initialFormData,
      dataReuniao: pauta.data_prevista || '',
      localReuniao: pauta.local_sugerido || '',
      assuntosPrincipais: pauta.titulo || '',
      deliberacoes: novasDeliberacoes
    });
    setMembrosPresentes([]);
    setAtaGerada('');
    setCurrentAtaId(null);
    setOriginalAtaData(null);
  }, []);

  const gerarAta = useCallback(() => {
    const d = formData;
    const activeMembros = membros.filter(m => m.ativo);
    const getMembro = (nome: string) => activeMembros.find(mb => mb.nome === nome);
    const tituloOficial = d.tituloDirigente || defaults?.tituloDirigente || 'Presbítero';
    
    const refMembro = (nome: string, formal: boolean = false) => {
      if (nome && (nome === d.pastorDirigente || (defaults?.pastorDirigente && nome === defaults.pastorDirigente))) {
        if (formal) return `${tituloOficial} ${nome}`;
        return `o ${tituloOficial} ${nome}`;
      }
      const m = getMembro(nome);
      if (!m) return nome;
      if (formal) {
        if (m.cargo) return `${m.cargo} ${m.nome}`;
        return m.nome;
      }
      if (m.cargo) return `${m.genero === 'feminino' ? 'a' : 'o'} ${m.cargo} ${nome}`;
      return `${m.genero === 'feminino' ? 'a irmã' : 'o irmão'} ${nome}`;
    };

    const data = d.dataReuniao ? new Date(d.dataReuniao + 'T12:00:00') : new Date();
    const meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
    const diaNum = data.getDate();
    const diaExtenso = diaNum === 1 ? "primeiro" : numeroParaExtenso(diaNum);
    const mesExtenso = meses[data.getMonth()];
    const anoExtenso = numeroParaExtenso(data.getFullYear());
    
    const formatHoraExtenso = (horario: string) => {
      if (!horario) return "___ horas e ___ minutos";
      const [h, m] = horario.split(':').map(Number);
      return `${numeroParaExtenso(h)} ${h === 1 ? 'hora' : 'horas'} e ${numeroParaExtenso(m)} ${m === 1 ? 'minuto' : 'minutos'}`;
    };

    function numeroParaExtenso(n: number) {
      return numeroPorExtenso(n);
    }

    const nomeIgrejaBase = (churchInfo?.nome && churchInfo.nome !== 'Todas as Unidades') 
      ? churchInfo.nome.toUpperCase() 
      : 'IGREJA EVANGÉLICA AVIVA';

    const cidadeIgreja = churchInfo?.cidade || '';
    const localInformado = d.localReuniao || '___';
    
    const localIgreja = cidadeIgreja && localInformado.toLowerCase().includes(cidadeIgreja.toLowerCase())
      ? `${nomeIgrejaBase}, situada na ${localInformado}`
      : cidadeIgreja
        ? `${nomeIgrejaBase}, em ${cidadeIgreja}, situada na ${localInformado}`
        : `${nomeIgrejaBase}, em ${localInformado}`;

    const cnpj = defaults?.cnpj ? ` - CNPJ: ${defaults.cnpj}` : '';
    const cidadeUF = churchInfo?.cidade && churchInfo?.estado 
      ? `, EM ${churchInfo.cidade.toUpperCase()}, ${churchInfo.estado.toUpperCase()}` 
      : '';
    let texto = `ATA DE ASSEMBLEIA ${d.tipoAssembleia.toUpperCase()} DA ${nomeIgrejaBase}${cidadeUF}${cnpj}, NA FORMA ABAIXO:\n\n`;

    texto += `Ao ${diaExtenso} dia do mês de ${mesExtenso} do ano de ${anoExtenso}, às ${formatHoraExtenso(d.horaInicio)}, no templo da ${localIgreja}, `;
    texto += `reuniram-se, em Assembleia ${d.tipoAssembleia.toLowerCase()}, os membros ativos desta igreja, sob a direção d${refMembro(d.pastorDirigente)}, para deliberar sobre ${d.assuntosPrincipais || 'situações diversas'}.\n\n`;

    if (d.semQuorum) {
      texto += `Não havendo quórum suficiente em primeira convocação, a assembleia foi instalada em segunda convocação, às ${formatHoraExtenso(d.horaSegundaChamada || "___")}, com os membros presentes, conforme determina o parágrafo único do Art. 53 do Estatuto. Sendo assim, ${refMembro(d.pastorDirigente)} declara abertos os trabalhos. `;
    } else {
      texto += `Após ter feito a chamada dos membros presentes, e havendo quórum suficiente, ${refMembro(d.pastorDirigente)} declara instalada a assembleia e abertos os trabalhos. `;
    }
    
    if (d.palavraInicial) {
      texto += `Ainda traz uma breve palavra sobre ${d.palavraInicial}. `;
    }

    if (d.hinoHarpa) {
      let hinoStr = d.hinoHarpa.trim();
      if (/^h\.?\s*nº?/i.test(hinoStr) || /^hino\s*nº?/i.test(hinoStr)) {
        hinoStr = hinoStr.replace(/^h\.?\s*nº?/i, '').replace(/^hino\s*nº?/i, '').trim();
      }
      texto += `Entoou-se o hino nº ${hinoStr} da Harpa Cristã. `;
    }
    
    if (d.aprovacaoAtaAnterior === 'unanimidade') {
      texto += `Em seguida, é feita a leitura da ata do mês anterior, sendo a mesma aprovada por unanimidade. `;
    } else if (d.aprovacaoAtaAnterior === 'ressalvas') {
      const nomeMembroRessalva = refMembro(d.ressalvaMembro);
      const esclarecimentos = d.ressalvaEsclarecimentos?.trim()
        ? `os devidos esclarecimentos (${d.ressalvaEsclarecimentos.trim()}) prestados por ${refMembro(d.pastorDirigente)}`
        : `os devidos esclarecimentos prestados por ${refMembro(d.pastorDirigente)}`;
      texto += `Em seguida, é feita a leitura da ata do mês anterior, havendo ressalva apresentada por ${nomeMembroRessalva}, que argumentou ${d.ressalvaMotivos || 'motivos diversos'}. `;
      texto += `Após ${esclarecimentos}, ${nomeMembroRessalva} `;
      if (d.ressalvaPosicaoFinal === 'retirou') {
        texto += `retirou a ressalva após os esclarecimentos prestados, sendo a ata aprovada. `;
      } else {
        texto += `manteve sua ressalva registrada na presente ata, sendo a mesma aprovada com ressalvas. `;
      }
    }
    
    const temTesoureira = Boolean(d.tesoureira);
    const temMes1 = Boolean(d.mes1.nome);
    const temMes2 = Boolean(d.incluirMes2 && d.mes2.nome);

    if (temTesoureira || temMes1 || temMes2) {
      const formatarDadosFinanceiros = (mesObj: DadosFinanceiros) => {
        const nomeMes = mesObj.nome || '___';
        const anoMes = mesObj.ano || new Date().getFullYear().toString();
        const caixaIni = valorPorExtenso(mesObj.caixaInicial || "R$ 0,00");
        const ent = valorPorExtenso(mesObj.entradas || "R$ 0,00");
        const sai = valorPorExtenso(mesObj.saidas || "R$ 0,00");
        const caixaFin = valorPorExtenso(mesObj.caixaFinal || "R$ 0,00");
        return `o caixa inicial da igreja, em ${nomeMes} do ano de ${anoMes}, foi de ${caixaIni}, a entrada de ${ent}, saída de ${sai} e tendo, como caixa final, a quantia de ${caixaFin}`;
      };

      if (d.relatorioMultiplosMeses) {
        const periodo = d.descricaoPeriodo || (temMes2 ? `${d.mes1.nome} e ${d.mes2.nome}` : d.mes1.nome);
        texto += `Dando continuidade, convoca ${refMembro(d.tesoureira)} para apresentar o relatório financeiro referente ao período de ${periodo}. `;
        texto += `Sendo assim, informou que em relação a ${d.mes1.nome}, ${formatarDadosFinanceiros(d.mes1)}. `;
        if (temMes2) {
          texto += `Em relação a ${d.mes2.nome}, ${formatarDadosFinanceiros(d.mes2)}. `;
        }
      } else {
        const mesFin = d.mes1;
        texto += `Dando continuidade, convoca ${refMembro(d.tesoureira)} para apresentar o relatório financeiro referente ao mês de ${mesFin.nome || '___'} de ${mesFin.ano}. `;
        texto += `Sendo assim, a mesma informou que ${formatarDadosFinanceiros(mesFin)}. `;
      }
      
      const tipoAprovacaoFin = d.aprovacaoFinanceira ? 'de forma unânime' : 'com ressalvas';
      if (d.aprovadorConselhoFiscal) {
        texto += `Após a apresentação, houve total apoio do conselho fiscal, representado por ${refMembro(d.aprovadorConselhoFiscal)}, e passou para a igreja a aprovação do relatório e seu conteúdo, sendo o mesmo aprovado ${tipoAprovacaoFin}.\n\n`;
      } else {
        texto += `Após a apresentação, o relatório foi aprovado ${tipoAprovacaoFin} pela assembleia.\n\n`;
      }
    }

    if (d.deliberacoes.length > 0) {
      texto += `Dando prosseguimento aos trabalhos, foram tratados os seguintes assuntos:\n`;
      d.deliberacoes.forEach((item) => {
        texto += `- ${item.texto}\n`;
      });
      texto += `\n`;
    }

    texto += `Feito isso, ${refMembro(d.pastorDirigente, true)} encerrou esta Assembleia ${d.tipoAssembleia}, às ${formatHoraExtenso(d.horaTermino).split(' e ')[0]}, orando e impetrando a bênção apostólica. `;
    texto += `E, por não haver mais nada a ser tratado, eu, ${d.nomeSecretario || '___'}, na qualidade de ${getMembro(d.nomeSecretario)?.genero === 'masculino' ? '1º Secretário' : '1ª Secretária'}, lavrei a presente Ata, que após lida e aprovada pela Assembleia, vai assinada, por mim, pelo ${refMembro(d.pastorDirigente, true)} e por todos os membros da igreja presentes nesta Assembleia.\n\n`;
    
    texto += `{{ASSINATURAS}}`;
    
    return texto;
  }, [formData, membros, churchInfo, defaults?.tituloDirigente, defaults?.pastorDirigente, defaults?.cnpj]);

  const salvarNoHistorico = useCallback((texto: string) => {
    const d = formData;
    if (!d.dataReuniao) return;
    const titulo = `${d.dataReuniao} – Ata ${d.tipoAssembleia}`;
    
    const novaAta: AtaHistorico = {
      id: currentAtaId || Date.now(), 
      titulo, 
      data: d.dataReuniao, 
      tipo: d.tipoAssembleia,
      dados: { ...d }, 
      membrosPresentes: [...membrosPresentes],
      ataTexto: texto, 
      geradoEm: new Date().toISOString(),
      fotosAssinaturaUrls: d.fotosAssinaturaUrls || [],
    };

    setHistorico(prev => {
      if (typeof currentAtaId === 'string' || typeof currentAtaId === 'number') {
        return prev.map(item => item.id === currentAtaId ? novaAta : item);
      }
      return [novaAta, ...prev];
    });

    if (profile?.church_id && user) {
      const areasModificadas: string[] = [];
      if (currentAtaId && originalAtaData) {
        if (texto !== originalAtaData.ataTexto) areasModificadas.push("Texto Redigido");
        if (JSON.stringify(membrosPresentes) !== JSON.stringify(originalAtaData.membrosPresentes)) areasModificadas.push("Lista de Presença");
        if (JSON.stringify(d.mes1) !== JSON.stringify(originalAtaData.dados.mes1) || JSON.stringify(d.mes2) !== JSON.stringify(originalAtaData.dados.mes2)) areasModificadas.push("Financeiro");
        if (JSON.stringify(d.deliberacoes) !== JSON.stringify(originalAtaData.dados.deliberacoes)) areasModificadas.push("Deliberações");
        if (d.dataReuniao !== originalAtaData.dados.dataReuniao || d.horaInicio !== originalAtaData.dados.horaInicio || d.pastorDirigente !== originalAtaData.dados.pastorDirigente || d.nomeSecretario !== originalAtaData.dados.nomeSecretario || d.tesoureira !== originalAtaData.dados.tesoureira) areasModificadas.push("Informações/Cargos");
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const extraAreas = (d as any).areasModificadas;
      const ataDataToSave = {
        titulo, 
        conteudo: texto, 
        dados_json: { ...d, tags: d.tags || [], membrosPresentes, areasModificadas: areasModificadas.length > 0 ? areasModificadas : extraAreas },
        tags: d.tags || [],
        church_id: (selectedChurchId && selectedChurchId !== 'all') ? selectedChurchId : profile.church_id,
        created_by: user.id
      };

      const query = typeof currentAtaId === 'string' 
        ? supabase.from('atas').update({ 
            titulo,
            conteudo: texto,
            dados_json: ataDataToSave.dados_json,
            tags: d.tags || [],
            updated_by: user.id
          }).eq('id', currentAtaId)
        : supabase.from('atas').insert({
            ...ataDataToSave,
            updated_by: user.id
          });

      query.select('id').single().then(async ({ data: ataData, error: saveErr }) => {
        if (saveErr) {
          console.error('Erro ao salvar no Supabase:', saveErr);
          toast.error(`Erro técnico: ${saveErr.message || 'Verifique o console'}`);
          return;
        }
        
        let savedId = currentAtaId;
        if (ataData) {
          savedId = ataData.id;
          setCurrentAtaId(ataData.id);
          setHistorico(prev => prev.map(item => item.id === novaAta.id ? { ...item, id: ataData.id } : item));
        }
        
        logAudit(currentAtaId ? 'EDITOU_ATA' : 'SALVOU_ATA', `Salvou a ata: ${titulo}`, 'atas');
        
        const finalAtaId = savedId;
        if (finalAtaId) {
          await supabase
            .from('assembly_tasks')
            .delete()
            .eq('ata_id', finalAtaId)
            .eq('status', 'pendente');

          const { data: existingTasks } = await supabase
            .from('assembly_tasks')
            .select('descricao')
            .eq('ata_id', finalAtaId)
            .eq('status', 'concluido');

          const concluidasSet = new Set((existingTasks || []).map(t => t.descricao));

          const tasks = d.deliberacoes.filter(del => del.isTask);
          if (tasks.length > 0) {
            const taskInserts = tasks
              .filter(t => !concluidasSet.has(t.texto))
              .map(t => ({
                church_id: profile.church_id,
                ata_id: finalAtaId,
                titulo: t.texto.substring(0, 100),
                descricao: t.texto,
                responsavel: t.taskResponsible,
                data_limite: t.taskDeadline,
                status: 'pendente'
              }));
            
            if (taskInserts.length > 0) {
              await supabase.from('assembly_tasks').insert(taskInserts);
            }
          }
        }
      });
    }
  }, [formData, membrosPresentes, profile, user, logAudit, currentAtaId, originalAtaData, selectedChurchId]);

  const carregarDoHistorico = useCallback((ata: AtaHistorico) => {
    setFormData({
      ...initialFormData,
      ...ata.dados,
      tags: ata.tags || ata.dados?.tags || [],
    });
    setMembrosPresentes(ata.membrosPresentes || []);
    setAtaGerada(ata.ataTexto);
    setCurrentAtaId(ata.id);
    setOriginalAtaData(ata);
  }, []);

  const loadAta = useCallback(async (id: string) => {
    const { data, error } = await supabase.from('atas').select('*').eq('id', id).single();
    if (error) {
      toast.error('Erro ao carregar ata do banco.');
      return;
    }
    if (data) {
      const h = data;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const dadosJson = h.dados_json as any;
      const ata: AtaHistorico = {
        id: h.id,
        titulo: h.titulo,
        data: dadosJson?.dataReuniao || '',
        tipo: dadosJson?.tipoAssembleia || '',
        dados: dadosJson,
        membrosPresentes: dadosJson?.membrosPresentes || [],
        ataTexto: h.conteudo || '',
        geradoEm: h.created_at,
        fotosAssinaturaUrls: dadosJson?.fotosAssinaturaUrls || (h.foto_assinatura_url ? [h.foto_assinatura_url] : []),
        tags: dadosJson?.tags || h.tags || [],
      };
      carregarDoHistorico(ata);
      setOriginalAtaData(ata);
    }
  }, [carregarDoHistorico]);

  const excluirDoHistorico = useCallback(async (id: number | string) => {
    setHistorico(prev => prev.filter(a => a.id !== id));
    if (typeof id === 'string') {
      await supabase.from('atas').delete().eq('id', id);
      logAudit('REMOVEU_ATA', `Excluiu a ata com ID: ${id}`, 'atas', id);
    }
  }, [logAudit]);

  const limparFormulario = useCallback(() => {
    setFormData(initialFormData);
    setMembrosPresentes([]);
    setAtaGerada('');
    setCurrentAtaId(null);
    setOriginalAtaData(null);
  }, []);

  const saveDefault = useCallback((key: string, value: string) => {
    setDefaults(prev => ({ ...prev, [key]: value }));
  }, [setDefaults]);

  const saveChurchDefaults = useCallback(async () => {
    const targetId = (selectedChurchId && selectedChurchId !== 'all')
      ? selectedChurchId
      : profile?.church_id;

    if (!targetId || (!isAdmin && !isMaster)) {
      return { syncedToCloud: false };
    }

    const payload: Record<string, string | null> = {
      cnpj: defaults?.cnpj || null,
      endereco: defaults?.localReuniao || null,
      titulo_dirigente_padrao: defaults?.tituloDirigente || 'Presbítero',
      dirigente_padrao: defaults?.pastorDirigente || null,
      secretario_padrao: defaults?.nomeSecretario || null,
      tesoureiro_padrao: defaults?.tesoureira || null,
    };

    const { error } = await supabase
      .from('churches')
      .update(payload as Record<string, unknown>)
      .eq('id', targetId);

    if (error) {
      console.warn('Configurações salvas localmente; sincronização na nuvem pendente de migration:', error.message);
      return { syncedToCloud: false, error: error.message };
    }

    return { syncedToCloud: true };
  }, [selectedChurchId, profile?.church_id, isAdmin, isMaster, defaults]);

  const loadDefaults = useCallback(() => {
    setFormData(prev => ({
      ...prev,
      tituloDirigente: defaults?.tituloDirigente || prev.tituloDirigente || 'Presbítero',
      pastorDirigente: defaults?.pastorDirigente || prev.pastorDirigente,
      localReuniao: defaults?.localReuniao || prev.localReuniao,
      assuntosPrincipais: defaults?.assuntosPrincipais || prev.assuntosPrincipais,
      tesoureira: defaults?.tesoureira || prev.tesoureira,
      nomeSecretario: defaults?.nomeSecretario || prev.nomeSecretario,
    }));
  }, [defaults]);

  const preencherTeste = useCallback(() => {
    const nomePastor = 'Airton Siqueira';
    const nomeSecretario = 'Adlai Brum Siqueira Marques';
    const nomeTesoureira = 'Thayná Ramos da Silva Barbosa';
    const nomeAprovador = 'Manoel Messias';

    setFormData(prev => ({
      ...prev,
      dataReuniao: '2025-11-08', 
      horaInicio: '19:30', 
      horaTermino: '21:00',
      pastorDirigente: nomePastor, 
      nomeSecretario: nomeSecretario,
      tesoureira: nomeTesoureira,
      localReuniao: 'Templo Sede', 
      assuntosPrincipais: 'Aclamação de Membros e Relatório Financeiro',
      palavraInicial: 'Salmo 133',
      hinoHarpa: '15',
      aprovadorConselhoFiscal: nomeAprovador,
      mes1: {
        nome: 'Outubro',
        ano: '2025',
        caixaInicial: 'R$ 500,00',
        entradas: 'R$ 1.200,00',
        saidas: 'R$ 300,00',
        caixaFinal: 'R$ 1.400,00'
      },
      deliberacoes: [
        { id: '1', texto: 'Aprovada a recepção de 02 novos membros por aclamação.' },
        { id: '2', texto: 'Definida a data da próxima festividade para o dia 20 de Dezembro.' }
      ]
    }));

    if (membros.length > 0) {
      setMembrosPresentes(membros.slice(0, 3).map(m => m.nome));
    } else {
      setMembrosPresentes([nomePastor, nomeSecretario, nomeTesoureira]);
    }
  }, [membros]);

  return {
    formData, updateField, updateMes,
    membros, addMembro, removeMembro, updateMembro,
    membrosPresentes, setMembrosPresentes, togglePresenca,
    deliberacoes: formData.deliberacoes, addDeliberacao, updateDeliberacao, removeDeliberacao,
    ataGerada, setAtaGerada, gerarAta,
    historico, salvarNoHistorico, carregarDoHistorico, excluirDoHistorico,
    limparFormulario, preencherTeste, loadAta, carregarDePauta,
    defaults, saveDefault, saveChurchDefaults, loadDefaults,
    currentAtaId,
    selectedChurchId, setSelectedChurchId,
    churches,
    churchInfo,
    churchError,
    presenceSessionId, setPresenceSessionId
  };
}
