export interface TemplateColumn {
    key: string
    name: string
    order: number
    color: string
    isDoneColumn: boolean
    requiresEvidence?: boolean
}

export interface BoardTemplate {
    label: string
    description: string
    columns: TemplateColumn[]
}

export const BOARD_TEMPLATES: Record<string, BoardTemplate> = {
    kanban: {
        label: "Kanban Clásico",
        description: "Esquema simple de tres columnas.",
        columns: [
            { key: "todo", name: "Por hacer", order: 0, color: "#fee2e2", isDoneColumn: false },
            { key: "doing", name: "En progreso", order: 1, color: "#fef3c7", isDoneColumn: false },
            { key: "done", name: "Listo", order: 2, color: "#dcfce7", isDoneColumn: true },
        ],
    },

    scrum: {
        label: "Desarrollo Scrum",
        description: "Incluye Backlog y fase de Review con evidencia obligatoria.",
        columns: [
            { key: "backlog", name: "Backlog", order: 0, color: "#e2e8f0", isDoneColumn: false },
            { key: "todo", name: "To Do", order: 1, color: "#fee2e2", isDoneColumn: false },
            { key: "progress", name: "In Progress", order: 2, color: "#fef3c7", isDoneColumn: false },
            { key: "review", name: "Review", order: 3, color: "#e0e7ff", isDoneColumn: false, requiresEvidence: true },
            { key: "done", name: "Done", order: 4, color: "#dcfce7", isDoneColumn: true },
        ],
    },

    sales: {
        label: "Ventas / CRM",
        description: "Tablero orientado a conversiones y cierre de oportunidades.",
        columns: [
            { key: "leads", name: "Leads", order: 0, color: "#f3e8ff", isDoneColumn: false },
            { key: "contacted", name: "Contactados", order: 1, color: "#dbeafe", isDoneColumn: false },
            { key: "proposal", name: "Propuesta enviada", order: 2, color: "#fef3c7", isDoneColumn: false },
            { key: "closed", name: "Cierre ganado", order: 3, color: "#dcfce7", isDoneColumn: true },
        ],
    },
}

export const getTemplateColumns = (template?: string): TemplateColumn[] => {
    const key = template && BOARD_TEMPLATES[template] ? template : "kanban"
    return BOARD_TEMPLATES[key].columns
}
