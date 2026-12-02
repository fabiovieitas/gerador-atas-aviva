import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { numeroPorExtenso, valorPorExtenso } from "@/lib/extenso";
import { safeParseArray } from "@/components/MeetingInfoSection";

// Mock do useAuth e do Supabase para testar a lógica pura do useAtaStore
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    profile: null,
    user: null,
    loading: false,
    isAdmin: false,
    isMaster: false,
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  SUPABASE_URL: "https://mock.supabase.co",
  supabase: {
    from: () => ({
      select: () => ({
        order: () => Promise.resolve({ data: [] }),
        eq: () => ({ maybeSingle: () => Promise.resolve({ data: null }) }),
      }),
    }),
    channel: () => ({
      on: () => ({ subscribe: () => ({}) }),
    }),
    removeChannel: () => {},
  },
}));

import { useAtaStore } from "@/hooks/useAtaStore";

describe("Utilitários de extenso e parsing", () => {
  it("converte números e valores monetários para extenso em pt-BR", () => {
    expect(numeroPorExtenso(15)).toBe("quinze");
    expect(numeroPorExtenso(2026)).toBe("dois mil e vinte e seis");
    expect(valorPorExtenso("R$ 1.250,50")).toBe(
      "R$ 1.250,50 (mil e duzentos e cinquenta reais e cinquenta centavos)"
    );
  });

  it("interpreta arrays em formato Postgres, JSON ou array nativo", () => {
    expect(safeParseArray(["Financeiro", "Reforma"])).toEqual(["Financeiro", "Reforma"]);
    expect(safeParseArray('{"Financeiro","Conselho Fiscal"}')).toEqual([
      "Financeiro",
      "Conselho Fiscal",
    ]);
    expect(safeParseArray('["Batismo"]')).toEqual(["Batismo"]);
    expect(safeParseArray(null)).toEqual([]);
  });
});

describe("useAtaStore - Geração formal de Atas e carregamento de Pauta", () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: string) => { store[k] = String(v); },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => { Object.keys(store).forEach((k) => delete store[k]); },
    });
  });

  it("inclui Hino da Harpa, Ressalva com esclarecimentos e Relatório Financeiro de 2 meses com ressalvas", () => {
    const { result } = renderHook(() => useAtaStore());

    act(() => {
      result.current.updateField("dataReuniao", "2026-05-01");
      result.current.updateField("horaInicio", "19:30");
      result.current.updateField("horaTermino", "21:00");
      result.current.updateField("pastorDirigente", "Fábio Vieitas");
      result.current.updateField("nomeSecretario", "Adlai Marques");
      result.current.updateField("tesoureira", "Thayná Barbosa");
      result.current.updateField("hinoHarpa", "15");
      result.current.updateField("aprovacaoAtaAnterior", "ressalvas");
      result.current.updateField("ressalvaMembro", "Carlos Silva");
      result.current.updateField("ressalvaMotivos", "divergência no horário registrado");
      result.current.updateField("ressalvaEsclarecimentos", "conferência com o livro de presença");
      result.current.updateField("ressalvaPosicaoFinal", "retirou");

      result.current.updateField("relatorioMultiplosMeses", true);
      result.current.updateField("descricaoPeriodo", "março e abril de 2026");
      result.current.updateMes("mes1", "nome", "Março");
      result.current.updateMes("mes1", "ano", "2026");
      result.current.updateMes("mes1", "caixaInicial", "R$ 100,00");
      result.current.updateMes("mes1", "entradas", "R$ 500,00");
      result.current.updateMes("mes1", "saidas", "R$ 200,00");

      result.current.updateField("incluirMes2", true);
      result.current.updateMes("mes2", "nome", "Abril");
      result.current.updateMes("mes2", "ano", "2026");
      result.current.updateMes("mes2", "caixaInicial", "R$ 400,00");
      result.current.updateMes("mes2", "entradas", "R$ 300,00");
      result.current.updateMes("mes2", "saidas", "R$ 100,00");

      result.current.updateField("aprovacaoFinanceira", false);
    });

    const texto = result.current.gerarAta();

    expect(texto).toContain("Entoou-se o hino nº 15 da Harpa Cristã.");
    expect(texto).toContain("Carlos Silva");
    expect(texto).toContain("divergência no horário registrado");
    expect(texto).toContain("conferência com o livro de presença");
    expect(texto).toContain("retirou a ressalva após os esclarecimentos prestados");
    expect(texto).toContain("março e abril de 2026");
    expect(texto).toContain("Março do ano de 2026");
    expect(texto).toContain("Abril do ano de 2026");
    expect(texto).toContain("aprovado com ressalvas");
  });

  it("carrega pauta preenchendo todas as deliberações sem itens vazios", () => {
    const { result } = renderHook(() => useAtaStore());

    act(() => {
      result.current.carregarDePauta({
        titulo: "Assembleia de Maio",
        data_prevista: "2026-05-10",
        local_sugerido: "Templo Sede",
        itens: ["Aprovação do balancete", "Calendário de missões", "   "],
      });
    });

    expect(result.current.formData.dataReuniao).toBe("2026-05-10");
    expect(result.current.formData.localReuniao).toBe("Templo Sede");
    expect(result.current.formData.assuntosPrincipais).toBe("Assembleia de Maio");
    expect(result.current.deliberacoes).toHaveLength(2);
    expect(result.current.deliberacoes[0].texto).toBe("Aprovação do balancete");
    expect(result.current.deliberacoes[1].texto).toBe("Calendário de missões");
  });
});
