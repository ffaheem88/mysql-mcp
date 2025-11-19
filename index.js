import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import mysql from "mysql2/promise";
import { z } from "zod";

// 1. Configuration (Edit these or use Environment Variables)
const dbConfig = {
    host: process.env.MYSQL_HOST || 'localhost',
    port: parseInt(process.env.MYSQL_PORT || '3306'),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASS || 'password',
    database: process.env.MYSQL_DB || 'database'
};

// 2. Initialize MCP Server
const server = new Server(
    {
        name: "my-custom-mysql",
        version: "1.0.0",
    },
    {
        capabilities: {
            tools: {},
        },
    }
);

// 3. Tool: Read-Only Query
server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
        tools: [
            {
                name: "query_database",
                description: "Run a READ-ONLY SQL query to inspect the database schema or data.",
                inputSchema: {
                    type: "object",
                    properties: {
                        sql: { type: "string", description: "The SQL query to execute (SELECT only)" },
                    },
                    required: ["sql"],
                },
            },
            {
                name: "list_tables",
                description: "List all tables in the database.",
                inputSchema: { type: "object", properties: {} },
            }
        ],
    };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);

        if (request.params.name === "query_database") {
            const sql = request.params.arguments.sql;
            if (!sql.trim().toUpperCase().startsWith("SELECT") && !sql.trim().toUpperCase().startsWith("SHOW")) {
                return { content: [{ type: "text", text: "Error: Only SELECT/SHOW queries are allowed for safety." }] };
            }
            const [rows] = await connection.execute(sql);
            return { content: [{ type: "text", text: JSON.stringify(rows, null, 2) }] };
        }

        if (request.params.name === "list_tables") {
            const [rows] = await connection.execute("SHOW TABLES");
            return { content: [{ type: "text", text: JSON.stringify(rows, null, 2) }] };
        }

        return { content: [{ type: "text", text: "Tool not found" }] };

    } catch (error) {
        return {
            content: [{ type: "text", text: `Database Error: ${error.message}` }],
            isError: true
        };
    } finally {
        if (connection) await connection.end();
    }
});

// 4. Start Server
async function run() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("MySQL MCP Server running on stdio"); // Logs to stderr don't break MCP
}

run().catch((error) => {
    console.error("Fatal Error:", error);
    process.exit(1);
});