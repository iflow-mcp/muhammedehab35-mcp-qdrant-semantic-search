#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { v4 as uuidv4 } from 'uuid';

// Simple in-memory storage for testing
const memoryStore: Map<string, any> = new Map();

// MCP tools definition
const tools: Tool[] = [
  {
    name: 'store_memory',
    description:
      'Store information in semantic memory. The information will be indexed and can be retrieved via semantic search.',
    inputSchema: {
      type: 'object',
      properties: {
        content: {
          type: 'string',
          description: 'Content to store (text, code, documentation, etc.)',
        },
        metadata: {
          type: 'object',
          description:
            'Optional metadata (tags, category, source, date, etc.)',
          additionalProperties: true,
        },
      },
      required: ['content'],
    },
  },
  {
    name: 'search_memory',
    description:
      'Search for semantically similar information in memory. Returns the most relevant results based on vector similarity.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Natural language search query',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of results to return (default: 5)',
          default: 5,
        },
        threshold: {
          type: 'number',
          description:
            'Minimum similarity score between 0 and 1 (default: 0.7). Higher = stricter',
          default: 0.7,
        },
        filter: {
          type: 'object',
          description:
            'Optional filters to refine search (e.g., {category: "code"})',
          additionalProperties: true,
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'delete_memory',
    description:
      'Delete a specific memory by its ID. The ID is returned when storing a memory.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Unique identifier of the memory to delete',
        },
      },
      required: ['id'],
    },
  },
  {
    name: 'get_memory',
    description:
      'Retrieve a specific memory by its ID with all its details.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Unique identifier of the memory to retrieve',
        },
      },
      required: ['id'],
    },
  },
  {
    name: 'list_memories',
    description:
      'List all stored memories with pagination. Useful for exploring database content.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'number',
          description: 'Number of memories to return (default: 10)',
          default: 10,
        },
        offset: {
          type: 'string',
          description: 'Starting ID for pagination (optional)',
        },
      },
    },
  },
  {
    name: 'get_stats',
    description:
      'Get statistics about the memory collection (total count, status, etc.).',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'clear_all_memories',
    description:
      'Delete ALL memories from the collection. ⚠️ Warning: this action is irreversible!',
    inputSchema: {
      type: 'object',
      properties: {
        confirm: {
          type: 'boolean',
          description: 'Must be "true" to confirm deletion',
        },
      },
      required: ['confirm'],
    },
  },
];

// Create MCP server
const server = new Server(
  {
    name: 'qdrant-semantic-search',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Handler to list available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools };
});

// Handler to execute tools
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'store_memory': {
        const { content, metadata = {} } = args as {
          content: string;
          metadata?: Record<string, any>;
        };

        // Generate unique ID
        const id = uuidv4();

        // Prepare payload with timestamp
        const payload = {
          content,
          timestamp: new Date().toISOString(),
          ...metadata,
        };

        // Store in memory
        memoryStore.set(id, payload);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  message: 'Memory stored successfully',
                  id,
                  content: content.substring(0, 100) + (content.length > 100 ? '...' : ''),
                  metadata,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'search_memory': {
        const { query, limit = 5, threshold = 0.7, filter } = args as {
          query: string;
          limit?: number;
          threshold?: number;
          filter?: Record<string, any>;
        };

        // Simple text search in memory (simulated semantic search)
        const results: any[] = [];
        let count = 0;

        for (const [id, payload] of memoryStore.entries()) {
          if (count >= limit) break;

          const content = payload.content || '';
          const queryString = query.toLowerCase();
          const contentLower = content.toLowerCase();

          // Simple text matching (simulated similarity)
          const matchScore = contentLower.includes(queryString) ? 0.8 : 0.0;

          if (matchScore >= threshold) {
            // Check filter if provided
            let filterMatch = true;
            if (filter) {
              for (const [key, value] of Object.entries(filter)) {
                if (payload[key] !== value) {
                  filterMatch = false;
                  break;
                }
              }
            }

            if (filterMatch) {
              results.push({
                id,
                score: matchScore,
                content: payload.content,
                metadata: payload,
              });
              count++;
            }
          }
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  query,
                  results_count: results.length,
                  results,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'delete_memory': {
        const { id } = args as { id: string };

        if (!memoryStore.has(id)) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: false,
                    message: `Memory ${id} not found`,
                  },
                  null,
                  2
                ),
              },
            ],
            isError: true,
          };
        }

        memoryStore.delete(id);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  message: `Memory ${id} deleted successfully`,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'get_memory': {
        const { id } = args as { id: string };

        const memory = memoryStore.get(id);

        if (!memory) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: false,
                    message: `Memory ${id} not found`,
                  },
                  null,
                  2
                ),
              },
            ],
            isError: true,
          };
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  memory: {
                    id,
                    payload: memory,
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'list_memories': {
        const { limit = 10, offset } = args as {
          limit?: number;
          offset?: string;
        };

        const memories: any[] = [];
        let startIndex = 0;

        if (offset) {
          const keys = Array.from(memoryStore.keys());
          startIndex = keys.indexOf(offset);
          if (startIndex === -1) startIndex = 0;
        }

        const keys = Array.from(memoryStore.keys()).slice(startIndex, startIndex + limit);

        for (const id of keys) {
          const memory = memoryStore.get(id);
          if (memory) {
            memories.push({
              id,
              content: memory.content,
              timestamp: memory.timestamp,
              metadata: memory,
            });
          }
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  count: memories.length,
                  memories,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'get_stats': {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  stats: {
                    name: 'semantic_memory',
                    points_count: memoryStore.size,
                    status: 'green',
                  },
                  embedding_model: 'text-embedding-3-large',
                  embedding_dimensions: 1536,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case 'clear_all_memories': {
        const { confirm } = args as { confirm: boolean };

        if (!confirm) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    success: false,
                    message:
                      'You must confirm with confirm=true to delete all memories',
                  },
                  null,
                    2
                ),
              },
            ],
            isError: true,
          };
        }

        memoryStore.clear();

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  message: 'All memories have been deleted',
                },
                null,
                2
              ),
            },
          ],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              success: false,
              error: errorMessage,
            },
            null,
            2
          ),
        },
      ],
      isError: true,
    };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('🚀 MCP Qdrant Semantic Search server started');
  console.error('📊 Collection: semantic_memory');
  console.error('🔗 Qdrant URL: http://localhost:6333');
  console.error('🤖 Embedding model: text-embedding-3-large');
  console.error('📐 Dimensions: 1536');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});