/**
 * Lo que la lectura de un archivo de Excel o CSV entrega. Lo usan las audiencias de Campañas y los contactos de marketing;
 * «Importar leads» (Conversaciones) lee su plantilla propia con `features/import/model/leadImportParser`.
 */
export interface LeadImportColumn {
    id: string;
    index: number;
    header: string;
    displayName: string;
    normalizedHeader: string;
    filledCount: number;
    sampleValues: string[];
    duplicateGroupSize: number;
}

export interface ParsedLeadImportFile {
    fileName: string;
    fileType: string;
    sheetName: string;
    sourceSystem: string;
    headerRowIndex: number;
    columns: LeadImportColumn[];
    rows: unknown[][];
    totalRows: number;
    encoding?: string;
}
