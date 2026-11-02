export const jsonToCsv = (data: any[]): string => {
    if (!data || data.length === 0) return ""

    const headers = Object.keys(data[0])
    const csvRows = []

    csvRows.push(headers.join(","))

    for (const row of data) {
        const values = headers.map((header) => {
            let val = row[header]
            if (val === null || val === undefined) val = ""
            if (typeof val === 'object') val = JSON.stringify(val)

            let stringVal = String(val)
            if (/^[=+\-@\t\r]/.test(stringVal)) stringVal = `'${stringVal}`
            if (stringVal.includes(",") || stringVal.includes('"') || stringVal.includes("\n")) {
                return `"${stringVal.replace(/"/g, '""')}"`
            }
            return stringVal
        })
        csvRows.push(values.join(","))
    }

    return csvRows.join("\n")
}
