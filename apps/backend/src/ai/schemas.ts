export const DECISION_SCHEMA = {
  "type": "object",
  "additionalProperties": false,
  "required": [
    "completed",
    "failed",
    "reason",
    "observedFacts",
    "action"
  ],
  "properties": {
    "completed": {
      "type": "boolean"
    },
    "failed": {
      "type": "boolean"
    },
    "reason": {
      "type": "string",
      "minLength": 1
    },
    "observedFacts": {
      "type": "object",
      "additionalProperties": {
        "type": "string"
      },
      "maxProperties": 12
    },
    "action": {
      "anyOf": [
        {
          "type": "null"
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "type",
            "x",
            "y"
          ],
          "properties": {
            "type": {
              "const": "tap"
            },
            "x": {
              "type": "integer",
              "minimum": 0
            },
            "y": {
              "type": "integer",
              "minimum": 0
            }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "type",
            "x1",
            "y1",
            "x2",
            "y2",
            "durationMs"
          ],
          "properties": {
            "type": {
              "const": "swipe"
            },
            "x1": {
              "type": "integer",
              "minimum": 0
            },
            "y1": {
              "type": "integer",
              "minimum": 0
            },
            "x2": {
              "type": "integer",
              "minimum": 0
            },
            "y2": {
              "type": "integer",
              "minimum": 0
            },
            "durationMs": {
              "type": "integer",
              "minimum": 1,
              "maximum": 60000
            }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "type",
            "text"
          ],
          "properties": {
            "type": {
              "const": "input_text"
            },
            "text": {
              "type": "string",
              "minLength": 1
            }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "type",
            "key"
          ],
          "properties": {
            "type": {
              "const": "key_event"
            },
            "key": {
              "enum": [
                "HOME",
                "BACK",
                "ENTER",
                "TAB",
                "ESCAPE",
                "DEL",
                "FORWARD_DEL",
                "APP_SWITCH"
              ]
            }
          }
        }
      ]
    }
  }
};

export const TASK_PLAN_SCHEMA = {
  "type": "object",
  "additionalProperties": false,
  "required": [
    "title",
    "summary",
    "facts",
    "tasks"
  ],
  "properties": {
    "title": {
      "type": "string",
      "minLength": 1
    },
    "summary": {
      "type": "string",
      "minLength": 1
    },
    "facts": {
      "type": "array",
      "maxItems": 20,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "key",
          "value"
        ],
        "properties": {
          "key": {
            "type": "string",
            "minLength": 1
          },
          "value": {
            "type": "string"
          }
        }
      }
    },
    "tasks": {
      "type": "array",
      "minItems": 1,
      "maxItems": 30,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id",
          "title",
          "instruction",
          "devices",
          "dependsOn",
          "ruleStep",
          "expectedResult",
          "expectedText",
          "captureAs"
        ],
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1
          },
          "ruleStep": {
            "type": "string",
            "minLength": 1
          },
          "title": {
            "type": "string",
            "minLength": 1
          },
          "instruction": {
            "type": "string",
            "minLength": 1
          },
          "devices": {
            "type": "array",
            "minItems": 1,
            "items": {
              "type": "string"
            }
          },
          "dependsOn": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "expectedResult": {
            "anyOf": [
              {
                "type": "null"
              },
              {
                "type": "string",
                "minLength": 1
              }
            ]
          },
          "expectedText": {
            "anyOf": [
              {
                "type": "null"
              },
              {
                "type": "string",
                "minLength": 1
              }
            ]
          },
          "captureAs": {
            "anyOf": [
              {
                "type": "null"
              },
              {
                "type": "string",
                "minLength": 1
              }
            ]
          }
        }
      }
    }
  }
};

export const RULE_DRAFT_SCHEMA = {
  "type": "object",
  "additionalProperties": false,
  "required": [
    "id",
    "title",
    "keywords",
    "preconditions",
    "steps",
    "passCriteria",
    "forbidden",
    "cleanup"
  ],
  "properties": {
    "id": {
      "type": "string",
      "minLength": 1
    },
    "title": {
      "type": "string",
      "minLength": 1
    },
    "keywords": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "string"
      }
    },
    "preconditions": {
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "steps": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "roles",
          "text"
        ],
        "properties": {
          "roles": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "text": {
            "type": "string",
            "minLength": 1
          }
        }
      }
    },
    "passCriteria": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "string"
      }
    },
    "forbidden": {
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "cleanup": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "roles",
          "text"
        ],
        "properties": {
          "roles": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "text": {
            "type": "string",
            "minLength": 1
          }
        }
      }
    }
  }
};
