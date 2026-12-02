import { Document, Paragraph, TextRun, AlignmentType, HeadingLevel, Packer, Table, TableRow, TableCell, WidthType, BorderStyle } from "docx";

interface SignatureData {
  secretarioNome: string;
  secretarioCargo: string;
  presidenteNome: string;
  presidenteCargo: string;
}

interface ChurchInfo {
  nome?: string;
  cidade?: string;
  estado?: string;
  cnpj?: string;
}

interface DocxExportOptions {
  numeroAtaFormatado?: string;
  hashAutenticidade?: string;
  membrosPresentes?: string[];
}

export async function exportarParaDocx(
  _titulo: string,
  textoAta: string,
  signatures: SignatureData,
  churchInfo?: ChurchInfo | null,
  options?: DocxExportOptions
): Promise<Blob> {
  const paragraphs: Paragraph[] = [];

  // 1. Cabeçalho Timbrado da Igreja
  if (churchInfo?.nome) {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: churchInfo.nome.toUpperCase(),
            bold: true,
            size: 26, // 13pt
            font: "Calibri",
          }),
        ],
      })
    );

    const subInfo: string[] = [];
    if (churchInfo.cnpj) subInfo.push(`CNPJ: ${churchInfo.cnpj}`);
    if (churchInfo.cidade) subInfo.push(`${churchInfo.cidade} - ${churchInfo.estado || "RJ"}`);

    if (subInfo.length > 0) {
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 180 },
          children: [
            new TextRun({
              text: subInfo.join("  •  "),
              italics: true,
              size: 19, // 9.5pt
              font: "Calibri",
              color: "555555",
            }),
          ],
        })
      );
    }
  }

  if (options?.numeroAtaFormatado) {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 80, after: 160 },
        children: [
          new TextRun({
            text: `ATA Nº ${options.numeroAtaFormatado}`,
            bold: true,
            size: 22,
            font: "Calibri",
            color: "2B5B63",
          }),
        ],
      })
    );
  }

  // 2. Parágrafos do texto da ata
  // Separa o texto e limpa {{ASSINATURAS}}
  const cleanText = textoAta.replace(/\{\{ASSINATURAS\}\}/g, "").trim();
  const rawParagraphs = cleanText.split(/\n\s*\n/);

  for (const block of rawParagraphs) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    // Se começar com ATA DE ASSEMBLEIA, formatamos como título principal
    const isTitle = trimmed.toUpperCase().startsWith("ATA DE ASSEMBLEIA") || trimmed.toUpperCase().startsWith("ATA DA ASSEMBLEIA");

    if (isTitle) {
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 200, after: 300 },
          children: [
            new TextRun({
              text: trimmed,
              bold: true,
              size: 24, // 12pt
              font: "Calibri",
            }),
          ],
        })
      );
    } else {
      // Parágrafo do corpo da ata (Justificado, recuo de primeira linha de 1.25cm = 708 twips)
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: { firstLine: 708 },
          spacing: { line: 276, after: 180 }, // 1.15 line spacing
          children: [
            new TextRun({
              text: trimmed,
              size: 22, // 11pt
              font: "Calibri",
            }),
          ],
        })
      );
    }
  }

  // 3. Espaçamento antes das assinaturas
  paragraphs.push(
    new Paragraph({
      spacing: { before: 500, after: 200 },
      children: [new TextRun("")],
    })
  );

  // 4. Assinaturas lado a lado (2 colunas: Secretário à esquerda, Dirigente à direita)
  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  };

  const buildSignatureCell = (nome: string, cargo: string) =>
    new TableCell({
      width: { size: 50, type: WidthType.PERCENTAGE },
      borders: noBorders,
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 300, after: 80 },
          children: [
            new TextRun({
              text: "______________________________",
              size: 22,
              font: "Calibri",
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 30 },
          children: [
            new TextRun({
              text: nome,
              size: 22,
              font: "Calibri",
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 },
          children: [
            new TextRun({
              text: cargo,
              size: 20,
              font: "Calibri",
            }),
          ],
        }),
      ],
    });

  (paragraphs as (Paragraph | Table)[]).push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: noBorders,
      rows: [
        new TableRow({
          children: [
            buildSignatureCell(
              signatures.secretarioNome || "Secretário(a)",
              signatures.secretarioCargo || "Secretário(a)"
            ),
            buildSignatureCell(
              signatures.presidenteNome || "Pastor Dirigente",
              signatures.presidenteCargo || "1º Dirigente e Presbítero"
            ),
          ],
        }),
      ],
    })
  );

  // 6. Lista Nominal de Membros Presentes (opcional)
  if (options?.membrosPresentes && options.membrosPresentes.length > 0) {
    const ordenados = [...options.membrosPresentes].sort((a, b) => a.localeCompare(b, "pt-BR"));
    paragraphs.push(
      new Paragraph({
        spacing: { before: 300, after: 100 },
        children: [
          new TextRun({
            text: `LISTA NOMINAL DE MEMBROS PRESENTES (${ordenados.length})`,
            bold: true,
            size: 20,
            font: "Calibri",
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: ordenados.join("; ") + ".",
            size: 19,
            font: "Calibri",
            color: "333333",
          }),
        ],
      })
    );
  }

  // 7. Código Verificador de Autenticidade
  if (options?.hashAutenticidade) {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 240, after: 60 },
        children: [
          new TextRun({
            text: `Autenticidade Digital: ${options.hashAutenticidade} • Documento oficial registrado no Sistema de Atas da Igreja Evangélica AVIVA`,
            size: 16,
            font: "Calibri",
            color: "666666",
            italics: true,
          }),
        ],
      })
    );
  }

  // Criação do documento DOCX
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440,    // 2.54 cm
              bottom: 1440, // 2.54 cm
              left: 1700,   // ~3.0 cm (padrão de ata/cartório)
              right: 1440,  // 2.54 cm
            },
          },
        },
        children: paragraphs,
      },
    ],
  });

  return await Packer.toBlob(doc);
}

