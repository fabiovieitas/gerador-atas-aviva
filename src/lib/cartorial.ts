import type { AtaFormData } from "@/types/ata";

export interface AtaTemplateAVIVA {
  id: string;
  nome: string;
  descricao: string;
  tipoAssembleia: "Ordinária" | "Extraordinária";
  assuntosPrincipais: string;
  tags: string[];
  deliberacoes: string[];
}

export const AVIVA_TEMPLATES: AtaTemplateAVIVA[] = [
  {
    id: "ordinaria-mensal",
    nome: "Assembleia Ordinária Mensal",
    descricao: "Leitura da ata anterior, relatório financeiro mensal e assuntos gerais.",
    tipoAssembleia: "Ordinária",
    assuntosPrincipais: "Aprovação da ata anterior, prestação de contas mensal e assuntos gerais",
    tags: ["Financeiro"],
    deliberacoes: [
      "Apresentados os comunicados gerais do ministério e calendário do próximo mês.",
    ],
  },
  {
    id: "prestacao-contas-anual",
    nome: "Prestação de Contas Anual",
    descricao: "Balanço financeiro anual, parecer do Conselho Fiscal e orçamento.",
    tipoAssembleia: "Ordinária",
    assuntosPrincipais: "Prestação de contas anual, parecer do Conselho Fiscal e previsão orçamentária",
    tags: ["Financeiro", "Conselho Fiscal"],
    deliberacoes: [
      "Aprovado o balanço financeiro anual após leitura do parecer favorável do Conselho Fiscal.",
    ],
  },
  {
    id: "recepcao-desligamento",
    nome: "Recepção / Desligamento de Membros",
    descricao: "Aclamação, batismo, carta de transferência ou desligamento.",
    tipoAssembleia: "Extraordinária",
    assuntosPrincipais: "Recepção de novos membros e atualização do rol de membros",
    tags: ["Batismo", "Desligamento"],
    deliberacoes: [
      "Aprovada por unanimidade a recepção dos novos membros apresentados à igreja.",
    ],
  },
  {
    id: "eleicao-diretoria",
    nome: "Eleição de Diretoria / Conselho",
    descricao: "Apresentação de candidatos, votação e posse conforme Estatuto.",
    tipoAssembleia: "Extraordinária",
    assuntosPrincipais: "Eleição e posse de membros da Diretoria e Conselho Fiscal",
    tags: ["Eleição", "Pastoral"],
    deliberacoes: [
      "Realizada a votação estatutária, sendo eleitos e empossados os membros indicados.",
    ],
  },
  {
    id: "reforma-patrimonio",
    nome: "Reforma Estatutária / Patrimônio (2/3)",
    descricao: "Pauta especial que exige quórum qualificado de 2/3 (Art. 53).",
    tipoAssembleia: "Extraordinária",
    assuntosPrincipais: "Deliberação sobre reforma estatutária / patrimônio da igreja (quórum de 2/3)",
    tags: ["Patrimônio", "Reforma"],
    deliberacoes: [
      "Constatado o quórum qualificado de 2/3 dos membros ativos, foi aprovada a proposição apresentada.",
    ],
  },
];

/**
 * Formata o número oficial da ata no padrão cartorial (ex: 001/2026).
 */
export function formatarNumeroAta(numero?: number | null, ano?: number | null): string {
  if (!numero) return "";
  const numStr = String(numero).padStart(3, "0");
  const anoStr = ano ? String(ano) : String(new Date().getFullYear());
  return `${numStr}/${anoStr}`;
}

/**
 * Gera um código verificador de integridade (SHA-256 truncado) para o texto da ata.
 */
export async function gerarHashAutenticidade(texto: string): Promise<string> {
  const input = texto.trim();
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hex = hashArray
      .slice(0, 6)
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join("");
    return `AVIVA-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
  }

  // Fallback determinístico simples caso crypto.subtle não esteja disponível
  let acc = 2166136261;
  for (let i = 0; i < input.length; i++) {
    acc ^= input.charCodeAt(i);
    acc = Math.imul(acc, 16777619);
  }
  const hex = (acc >>> 0).toString(16).padStart(8, "0").toUpperCase();
  return `AVIVA-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

/**
 * Aplica um modelo pronto AVIVA sobre os dados atuais do formulário.
 */
export function aplicarModeloAVIVA(
  prev: AtaFormData,
  template: AtaTemplateAVIVA
): AtaFormData {
  return {
    ...prev,
    tipoAssembleia: template.tipoAssembleia,
    assuntosPrincipais: template.assuntosPrincipais,
    tags: Array.from(new Set([...(prev.tags || []), ...template.tags])),
    deliberacoes: template.deliberacoes.map((texto, idx) => ({
      id: `${Date.now()}-${idx}`,
      texto,
    })),
  };
}

