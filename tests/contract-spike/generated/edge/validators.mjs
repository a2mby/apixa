var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) =>
  function __require() {
    return (
      mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod),
      mod.exports
    );
  };

// node_modules/ajv/dist/runtime/ucs2length.js
var require_ucs2length = __commonJS({
  "node_modules/ajv/dist/runtime/ucs2length.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    function ucs2length(str) {
      const len = str.length;
      let length = 0;
      let pos = 0;
      let value;
      while (pos < len) {
        length++;
        value = str.charCodeAt(pos++);
        if (value >= 55296 && value <= 56319 && pos < len) {
          value = str.charCodeAt(pos);
          if ((value & 64512) === 56320) pos++;
        }
      }
      return length;
    }
    exports.default = ucs2length;
    ucs2length.code = 'require("ajv/dist/runtime/ucs2length").default';
  },
});

// Ajv standalone output (validators)
var ApiError = validate20;
var func0 = Object.prototype.hasOwnProperty;
var func63 = require_ucs2length().default;
function validate20(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate20.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if (
        ((data.code === void 0 || !func0.call(data, "code")) && (missing0 = "code")) ||
        ((data.message === void 0 || !func0.call(data, "message")) && (missing0 = "message"))
      ) {
        validate20.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        const _errs1 = errors;
        for (const key0 of Object.keys(data)) {
          if (!(key0 === "code" || key0 === "message")) {
            validate20.errors = [
              {
                instancePath,
                schemaPath: "#/additionalProperties",
                keyword: "additionalProperties",
                params: { additionalProperty: key0 },
                message: "must NOT have additional properties",
              },
            ];
            return false;
            break;
          }
        }
        if (_errs1 === errors) {
          if (data.code !== void 0 && func0.call(data, "code")) {
            let data0 = data.code;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (typeof data0 === "string") {
                if (func63(data0) > 40) {
                  validate20.errors = [
                    {
                      instancePath: instancePath + "/code",
                      schemaPath: "#/properties/code/maxLength",
                      keyword: "maxLength",
                      params: { limit: 40 },
                      message: "must NOT have more than 40 characters",
                    },
                  ];
                  return false;
                }
              } else {
                validate20.errors = [
                  {
                    instancePath: instancePath + "/code",
                    schemaPath: "#/properties/code/type",
                    keyword: "type",
                    params: { type: "string" },
                    message: "must be string",
                  },
                ];
                return false;
              }
            }
            var valid0 = _errs2 === errors;
          } else {
            var valid0 = true;
          }
          if (valid0) {
            if (data.message !== void 0 && func0.call(data, "message")) {
              let data1 = data.message;
              const _errs4 = errors;
              if (errors === _errs4) {
                if (typeof data1 === "string") {
                  if (func63(data1) > 500) {
                    validate20.errors = [
                      {
                        instancePath: instancePath + "/message",
                        schemaPath: "#/properties/message/maxLength",
                        keyword: "maxLength",
                        params: { limit: 500 },
                        message: "must NOT have more than 500 characters",
                      },
                    ];
                    return false;
                  }
                } else {
                  validate20.errors = [
                    {
                      instancePath: instancePath + "/message",
                      schemaPath: "#/properties/message/type",
                      keyword: "type",
                      params: { type: "string" },
                      message: "must be string",
                    },
                  ];
                  return false;
                }
              }
              var valid0 = _errs4 === errors;
            } else {
              var valid0 = true;
            }
          }
        }
      }
    } else {
      validate20.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate20.errors = vErrors;
  return errors === 0;
}
validate20.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var Item = validate21;
var schema32 = {
  additionalProperties: false,
  properties: {
    id: { type: "integer" },
    name: { maxLength: 100, type: "string" },
    role: { enum: ["admin", "member"] },
    tags: {
      items: { maxLength: 20, type: "string" },
      maxItems: 5,
      type: "array",
      uniqueItems: true,
    },
  },
  required: ["id", "name", "role"],
  type: "object",
  $id: "apixa-contract:/schemas/Item",
};
function validate21(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate21.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if (
        ((data.id === void 0 || !func0.call(data, "id")) && (missing0 = "id")) ||
        ((data.name === void 0 || !func0.call(data, "name")) && (missing0 = "name")) ||
        ((data.role === void 0 || !func0.call(data, "role")) && (missing0 = "role"))
      ) {
        validate21.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        const _errs1 = errors;
        for (const key0 of Object.keys(data)) {
          if (!(key0 === "id" || key0 === "name" || key0 === "role" || key0 === "tags")) {
            validate21.errors = [
              {
                instancePath,
                schemaPath: "#/additionalProperties",
                keyword: "additionalProperties",
                params: { additionalProperty: key0 },
                message: "must NOT have additional properties",
              },
            ];
            return false;
            break;
          }
        }
        if (_errs1 === errors) {
          if (data.id !== void 0 && func0.call(data, "id")) {
            let data0 = data.id;
            const _errs2 = errors;
            if (!(typeof data0 == "number" && !(data0 % 1) && !isNaN(data0) && isFinite(data0))) {
              validate21.errors = [
                {
                  instancePath: instancePath + "/id",
                  schemaPath: "#/properties/id/type",
                  keyword: "type",
                  params: { type: "integer" },
                  message: "must be integer",
                },
              ];
              return false;
            }
            var valid0 = _errs2 === errors;
          } else {
            var valid0 = true;
          }
          if (valid0) {
            if (data.name !== void 0 && func0.call(data, "name")) {
              let data1 = data.name;
              const _errs4 = errors;
              if (errors === _errs4) {
                if (typeof data1 === "string") {
                  if (func63(data1) > 100) {
                    validate21.errors = [
                      {
                        instancePath: instancePath + "/name",
                        schemaPath: "#/properties/name/maxLength",
                        keyword: "maxLength",
                        params: { limit: 100 },
                        message: "must NOT have more than 100 characters",
                      },
                    ];
                    return false;
                  }
                } else {
                  validate21.errors = [
                    {
                      instancePath: instancePath + "/name",
                      schemaPath: "#/properties/name/type",
                      keyword: "type",
                      params: { type: "string" },
                      message: "must be string",
                    },
                  ];
                  return false;
                }
              }
              var valid0 = _errs4 === errors;
            } else {
              var valid0 = true;
            }
            if (valid0) {
              if (data.role !== void 0 && func0.call(data, "role")) {
                let data2 = data.role;
                const _errs6 = errors;
                if (!(data2 === "admin" || data2 === "member")) {
                  validate21.errors = [
                    {
                      instancePath: instancePath + "/role",
                      schemaPath: "#/properties/role/enum",
                      keyword: "enum",
                      params: { allowedValues: schema32.properties.role.enum },
                      message: "must be equal to one of the allowed values",
                    },
                  ];
                  return false;
                }
                var valid0 = _errs6 === errors;
              } else {
                var valid0 = true;
              }
              if (valid0) {
                if (data.tags !== void 0 && func0.call(data, "tags")) {
                  let data3 = data.tags;
                  const _errs7 = errors;
                  if (errors === _errs7) {
                    if (Array.isArray(data3)) {
                      if (data3.length > 5) {
                        validate21.errors = [
                          {
                            instancePath: instancePath + "/tags",
                            schemaPath: "#/properties/tags/maxItems",
                            keyword: "maxItems",
                            params: { limit: 5 },
                            message: "must NOT have more than 5 items",
                          },
                        ];
                        return false;
                      } else {
                        var valid1 = true;
                        const len0 = data3.length;
                        for (let i0 = 0; i0 < len0; i0++) {
                          let data4 = data3[i0];
                          const _errs9 = errors;
                          if (errors === _errs9) {
                            if (typeof data4 === "string") {
                              if (func63(data4) > 20) {
                                validate21.errors = [
                                  {
                                    instancePath: instancePath + "/tags/" + i0,
                                    schemaPath: "#/properties/tags/items/maxLength",
                                    keyword: "maxLength",
                                    params: { limit: 20 },
                                    message: "must NOT have more than 20 characters",
                                  },
                                ];
                                return false;
                              }
                            } else {
                              validate21.errors = [
                                {
                                  instancePath: instancePath + "/tags/" + i0,
                                  schemaPath: "#/properties/tags/items/type",
                                  keyword: "type",
                                  params: { type: "string" },
                                  message: "must be string",
                                },
                              ];
                              return false;
                            }
                          }
                          var valid1 = _errs9 === errors;
                          if (!valid1) {
                            break;
                          }
                        }
                        if (valid1) {
                          let i1 = data3.length;
                          let j0;
                          if (i1 > 1) {
                            const indices0 = {};
                            for (; i1--;) {
                              let item0 = data3[i1];
                              if (typeof item0 !== "string") {
                                continue;
                              }
                              if (typeof indices0[item0] == "number") {
                                j0 = indices0[item0];
                                validate21.errors = [
                                  {
                                    instancePath: instancePath + "/tags",
                                    schemaPath: "#/properties/tags/uniqueItems",
                                    keyword: "uniqueItems",
                                    params: { i: i1, j: j0 },
                                    message:
                                      "must NOT have duplicate items (items ## " +
                                      j0 +
                                      " and " +
                                      i1 +
                                      " are identical)",
                                  },
                                ];
                                return false;
                                break;
                              }
                              indices0[item0] = i1;
                            }
                          }
                        }
                      }
                    } else {
                      validate21.errors = [
                        {
                          instancePath: instancePath + "/tags",
                          schemaPath: "#/properties/tags/type",
                          keyword: "type",
                          params: { type: "array" },
                          message: "must be array",
                        },
                      ];
                      return false;
                    }
                  }
                  var valid0 = _errs7 === errors;
                } else {
                  var valid0 = true;
                }
              }
            }
          }
        }
      }
    } else {
      validate21.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate21.errors = vErrors;
  return errors === 0;
}
validate21.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var NewItem = validate22;
function validate22(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate22.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if ((data.name === void 0 || !func0.call(data, "name")) && (missing0 = "name")) {
        validate22.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        const _errs1 = errors;
        for (const key0 of Object.keys(data)) {
          if (!(key0 === "name")) {
            validate22.errors = [
              {
                instancePath,
                schemaPath: "#/additionalProperties",
                keyword: "additionalProperties",
                params: { additionalProperty: key0 },
                message: "must NOT have additional properties",
              },
            ];
            return false;
            break;
          }
        }
        if (_errs1 === errors) {
          if (data.name !== void 0 && func0.call(data, "name")) {
            let data0 = data.name;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (typeof data0 === "string") {
                if (func63(data0) > 100) {
                  validate22.errors = [
                    {
                      instancePath: instancePath + "/name",
                      schemaPath: "#/properties/name/maxLength",
                      keyword: "maxLength",
                      params: { limit: 100 },
                      message: "must NOT have more than 100 characters",
                    },
                  ];
                  return false;
                }
              } else {
                validate22.errors = [
                  {
                    instancePath: instancePath + "/name",
                    schemaPath: "#/properties/name/type",
                    keyword: "type",
                    params: { type: "string" },
                    message: "must be string",
                  },
                ];
                return false;
              }
            }
          }
        }
      }
    } else {
      validate22.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate22.errors = vErrors;
  return errors === 0;
}
validate22.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var NewNote = validate23;
function validate23(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate23.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if ((data.text === void 0 || !func0.call(data, "text")) && (missing0 = "text")) {
        validate23.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        const _errs1 = errors;
        for (const key0 of Object.keys(data)) {
          if (!(key0 === "text")) {
            validate23.errors = [
              {
                instancePath,
                schemaPath: "#/additionalProperties",
                keyword: "additionalProperties",
                params: { additionalProperty: key0 },
                message: "must NOT have additional properties",
              },
            ];
            return false;
            break;
          }
        }
        if (_errs1 === errors) {
          if (data.text !== void 0 && func0.call(data, "text")) {
            let data0 = data.text;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (typeof data0 === "string") {
                if (func63(data0) > 500) {
                  validate23.errors = [
                    {
                      instancePath: instancePath + "/text",
                      schemaPath: "#/properties/text/maxLength",
                      keyword: "maxLength",
                      params: { limit: 500 },
                      message: "must NOT have more than 500 characters",
                    },
                  ];
                  return false;
                }
              } else {
                validate23.errors = [
                  {
                    instancePath: instancePath + "/text",
                    schemaPath: "#/properties/text/type",
                    keyword: "type",
                    params: { type: "string" },
                    message: "must be string",
                  },
                ];
                return false;
              }
            }
          }
        }
      }
    } else {
      validate23.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate23.errors = vErrors;
  return errors === 0;
}
validate23.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var Note = validate24;
function validate24(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate24.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if (
        ((data.id === void 0 || !func0.call(data, "id")) && (missing0 = "id")) ||
        ((data.text === void 0 || !func0.call(data, "text")) && (missing0 = "text"))
      ) {
        validate24.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        const _errs1 = errors;
        for (const key0 of Object.keys(data)) {
          if (!(key0 === "id" || key0 === "text")) {
            validate24.errors = [
              {
                instancePath,
                schemaPath: "#/additionalProperties",
                keyword: "additionalProperties",
                params: { additionalProperty: key0 },
                message: "must NOT have additional properties",
              },
            ];
            return false;
            break;
          }
        }
        if (_errs1 === errors) {
          if (data.id !== void 0 && func0.call(data, "id")) {
            let data0 = data.id;
            const _errs2 = errors;
            if (!(typeof data0 == "number" && !(data0 % 1) && !isNaN(data0) && isFinite(data0))) {
              validate24.errors = [
                {
                  instancePath: instancePath + "/id",
                  schemaPath: "#/properties/id/type",
                  keyword: "type",
                  params: { type: "integer" },
                  message: "must be integer",
                },
              ];
              return false;
            }
            var valid0 = _errs2 === errors;
          } else {
            var valid0 = true;
          }
          if (valid0) {
            if (data.text !== void 0 && func0.call(data, "text")) {
              let data1 = data.text;
              const _errs4 = errors;
              if (errors === _errs4) {
                if (typeof data1 === "string") {
                  if (func63(data1) > 500) {
                    validate24.errors = [
                      {
                        instancePath: instancePath + "/text",
                        schemaPath: "#/properties/text/maxLength",
                        keyword: "maxLength",
                        params: { limit: 500 },
                        message: "must NOT have more than 500 characters",
                      },
                    ];
                    return false;
                  }
                } else {
                  validate24.errors = [
                    {
                      instancePath: instancePath + "/text",
                      schemaPath: "#/properties/text/type",
                      keyword: "type",
                      params: { type: "string" },
                      message: "must be string",
                    },
                  ];
                  return false;
                }
              }
              var valid0 = _errs4 === errors;
            } else {
              var valid0 = true;
            }
          }
        }
      }
    } else {
      validate24.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate24.errors = vErrors;
  return errors === 0;
}
validate24.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var Problem = validate25;
function validate25(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate25.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if (
        ((data.title === void 0 || !func0.call(data, "title")) && (missing0 = "title")) ||
        ((data.status === void 0 || !func0.call(data, "status")) && (missing0 = "status"))
      ) {
        validate25.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        if (data.status !== void 0 && func0.call(data, "status")) {
          let data0 = data.status;
          const _errs1 = errors;
          if (!(typeof data0 == "number" && !(data0 % 1) && !isNaN(data0) && isFinite(data0))) {
            validate25.errors = [
              {
                instancePath: instancePath + "/status",
                schemaPath: "#/properties/status/type",
                keyword: "type",
                params: { type: "integer" },
                message: "must be integer",
              },
            ];
            return false;
          }
          var valid0 = _errs1 === errors;
        } else {
          var valid0 = true;
        }
        if (valid0) {
          if (data.title !== void 0 && func0.call(data, "title")) {
            let data1 = data.title;
            const _errs3 = errors;
            if (errors === _errs3) {
              if (typeof data1 === "string") {
                if (func63(data1) > 200) {
                  validate25.errors = [
                    {
                      instancePath: instancePath + "/title",
                      schemaPath: "#/properties/title/maxLength",
                      keyword: "maxLength",
                      params: { limit: 200 },
                      message: "must NOT have more than 200 characters",
                    },
                  ];
                  return false;
                }
              } else {
                validate25.errors = [
                  {
                    instancePath: instancePath + "/title",
                    schemaPath: "#/properties/title/type",
                    keyword: "type",
                    params: { type: "string" },
                    message: "must be string",
                  },
                ];
                return false;
              }
            }
            var valid0 = _errs3 === errors;
          } else {
            var valid0 = true;
          }
        }
      }
    } else {
      validate25.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate25.errors = vErrors;
  return errors === 0;
}
validate25.evaluated = {
  props: { status: true, title: true },
  dynamicProps: false,
  dynamicItems: false,
};
var itemList = validate26;
function validate26(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate26.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (Array.isArray(data)) {
      if (data.length > 10) {
        validate26.errors = [
          {
            instancePath,
            schemaPath: "#/maxItems",
            keyword: "maxItems",
            params: { limit: 10 },
            message: "must NOT have more than 10 items",
          },
        ];
        return false;
      } else {
        var valid0 = true;
        const len0 = data.length;
        for (let i0 = 0; i0 < len0; i0++) {
          let data0 = data[i0];
          const _errs1 = errors;
          const _errs2 = errors;
          if (errors === _errs2) {
            if (data0 && typeof data0 == "object" && !Array.isArray(data0)) {
              let missing0;
              if (
                ((data0.id === void 0 || !func0.call(data0, "id")) && (missing0 = "id")) ||
                ((data0.name === void 0 || !func0.call(data0, "name")) && (missing0 = "name")) ||
                ((data0.role === void 0 || !func0.call(data0, "role")) && (missing0 = "role"))
              ) {
                validate26.errors = [
                  {
                    instancePath: instancePath + "/" + i0,
                    schemaPath: "apixa-contract:/schemas/Item/required",
                    keyword: "required",
                    params: { missingProperty: missing0 },
                    message: "must have required property '" + missing0 + "'",
                  },
                ];
                return false;
              } else {
                const _errs4 = errors;
                for (const key0 of Object.keys(data0)) {
                  if (!(key0 === "id" || key0 === "name" || key0 === "role" || key0 === "tags")) {
                    validate26.errors = [
                      {
                        instancePath: instancePath + "/" + i0,
                        schemaPath: "apixa-contract:/schemas/Item/additionalProperties",
                        keyword: "additionalProperties",
                        params: { additionalProperty: key0 },
                        message: "must NOT have additional properties",
                      },
                    ];
                    return false;
                    break;
                  }
                }
                if (_errs4 === errors) {
                  if (data0.id !== void 0 && func0.call(data0, "id")) {
                    let data1 = data0.id;
                    const _errs5 = errors;
                    if (!(
                      typeof data1 == "number" &&
                      !(data1 % 1) &&
                      !isNaN(data1) &&
                      isFinite(data1)
                    )) {
                      validate26.errors = [
                        {
                          instancePath: instancePath + "/" + i0 + "/id",
                          schemaPath: "apixa-contract:/schemas/Item/properties/id/type",
                          keyword: "type",
                          params: { type: "integer" },
                          message: "must be integer",
                        },
                      ];
                      return false;
                    }
                    var valid2 = _errs5 === errors;
                  } else {
                    var valid2 = true;
                  }
                  if (valid2) {
                    if (data0.name !== void 0 && func0.call(data0, "name")) {
                      let data2 = data0.name;
                      const _errs7 = errors;
                      if (errors === _errs7) {
                        if (typeof data2 === "string") {
                          if (func63(data2) > 100) {
                            validate26.errors = [
                              {
                                instancePath: instancePath + "/" + i0 + "/name",
                                schemaPath:
                                  "apixa-contract:/schemas/Item/properties/name/maxLength",
                                keyword: "maxLength",
                                params: { limit: 100 },
                                message: "must NOT have more than 100 characters",
                              },
                            ];
                            return false;
                          }
                        } else {
                          validate26.errors = [
                            {
                              instancePath: instancePath + "/" + i0 + "/name",
                              schemaPath: "apixa-contract:/schemas/Item/properties/name/type",
                              keyword: "type",
                              params: { type: "string" },
                              message: "must be string",
                            },
                          ];
                          return false;
                        }
                      }
                      var valid2 = _errs7 === errors;
                    } else {
                      var valid2 = true;
                    }
                    if (valid2) {
                      if (data0.role !== void 0 && func0.call(data0, "role")) {
                        let data3 = data0.role;
                        const _errs9 = errors;
                        if (!(data3 === "admin" || data3 === "member")) {
                          validate26.errors = [
                            {
                              instancePath: instancePath + "/" + i0 + "/role",
                              schemaPath: "apixa-contract:/schemas/Item/properties/role/enum",
                              keyword: "enum",
                              params: { allowedValues: schema32.properties.role.enum },
                              message: "must be equal to one of the allowed values",
                            },
                          ];
                          return false;
                        }
                        var valid2 = _errs9 === errors;
                      } else {
                        var valid2 = true;
                      }
                      if (valid2) {
                        if (data0.tags !== void 0 && func0.call(data0, "tags")) {
                          let data4 = data0.tags;
                          const _errs10 = errors;
                          if (errors === _errs10) {
                            if (Array.isArray(data4)) {
                              if (data4.length > 5) {
                                validate26.errors = [
                                  {
                                    instancePath: instancePath + "/" + i0 + "/tags",
                                    schemaPath:
                                      "apixa-contract:/schemas/Item/properties/tags/maxItems",
                                    keyword: "maxItems",
                                    params: { limit: 5 },
                                    message: "must NOT have more than 5 items",
                                  },
                                ];
                                return false;
                              } else {
                                var valid3 = true;
                                const len1 = data4.length;
                                for (let i1 = 0; i1 < len1; i1++) {
                                  let data5 = data4[i1];
                                  const _errs12 = errors;
                                  if (errors === _errs12) {
                                    if (typeof data5 === "string") {
                                      if (func63(data5) > 20) {
                                        validate26.errors = [
                                          {
                                            instancePath: instancePath + "/" + i0 + "/tags/" + i1,
                                            schemaPath:
                                              "apixa-contract:/schemas/Item/properties/tags/items/maxLength",
                                            keyword: "maxLength",
                                            params: { limit: 20 },
                                            message: "must NOT have more than 20 characters",
                                          },
                                        ];
                                        return false;
                                      }
                                    } else {
                                      validate26.errors = [
                                        {
                                          instancePath: instancePath + "/" + i0 + "/tags/" + i1,
                                          schemaPath:
                                            "apixa-contract:/schemas/Item/properties/tags/items/type",
                                          keyword: "type",
                                          params: { type: "string" },
                                          message: "must be string",
                                        },
                                      ];
                                      return false;
                                    }
                                  }
                                  var valid3 = _errs12 === errors;
                                  if (!valid3) {
                                    break;
                                  }
                                }
                                if (valid3) {
                                  let i2 = data4.length;
                                  let j0;
                                  if (i2 > 1) {
                                    const indices0 = {};
                                    for (; i2--;) {
                                      let item0 = data4[i2];
                                      if (typeof item0 !== "string") {
                                        continue;
                                      }
                                      if (typeof indices0[item0] == "number") {
                                        j0 = indices0[item0];
                                        validate26.errors = [
                                          {
                                            instancePath: instancePath + "/" + i0 + "/tags",
                                            schemaPath:
                                              "apixa-contract:/schemas/Item/properties/tags/uniqueItems",
                                            keyword: "uniqueItems",
                                            params: { i: i2, j: j0 },
                                            message:
                                              "must NOT have duplicate items (items ## " +
                                              j0 +
                                              " and " +
                                              i2 +
                                              " are identical)",
                                          },
                                        ];
                                        return false;
                                        break;
                                      }
                                      indices0[item0] = i2;
                                    }
                                  }
                                }
                              }
                            } else {
                              validate26.errors = [
                                {
                                  instancePath: instancePath + "/" + i0 + "/tags",
                                  schemaPath: "apixa-contract:/schemas/Item/properties/tags/type",
                                  keyword: "type",
                                  params: { type: "array" },
                                  message: "must be array",
                                },
                              ];
                              return false;
                            }
                          }
                          var valid2 = _errs10 === errors;
                        } else {
                          var valid2 = true;
                        }
                      }
                    }
                  }
                }
              }
            } else {
              validate26.errors = [
                {
                  instancePath: instancePath + "/" + i0,
                  schemaPath: "apixa-contract:/schemas/Item/type",
                  keyword: "type",
                  params: { type: "object" },
                  message: "must be object",
                },
              ];
              return false;
            }
          }
          var valid0 = _errs1 === errors;
          if (!valid0) {
            break;
          }
        }
      }
    } else {
      validate26.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "array" },
          message: "must be array",
        },
      ];
      return false;
    }
  }
  validate26.errors = vErrors;
  return errors === 0;
}
validate26.evaluated = { items: true, dynamicProps: false, dynamicItems: false };
var item_list = validate27;
function validate27(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate27.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (Array.isArray(data)) {
      if (data.length > 1e3) {
        validate27.errors = [
          {
            instancePath,
            schemaPath: "#/maxItems",
            keyword: "maxItems",
            params: { limit: 1e3 },
            message: "must NOT have more than 1000 items",
          },
        ];
        return false;
      } else {
        var valid0 = true;
        const len0 = data.length;
        for (let i0 = 0; i0 < len0; i0++) {
          let data0 = data[i0];
          const _errs1 = errors;
          const _errs2 = errors;
          if (errors === _errs2) {
            if (data0 && typeof data0 == "object" && !Array.isArray(data0)) {
              let missing0;
              if (
                ((data0.id === void 0 || !func0.call(data0, "id")) && (missing0 = "id")) ||
                ((data0.name === void 0 || !func0.call(data0, "name")) && (missing0 = "name")) ||
                ((data0.role === void 0 || !func0.call(data0, "role")) && (missing0 = "role"))
              ) {
                validate27.errors = [
                  {
                    instancePath: instancePath + "/" + i0,
                    schemaPath: "apixa-contract:/schemas/Item/required",
                    keyword: "required",
                    params: { missingProperty: missing0 },
                    message: "must have required property '" + missing0 + "'",
                  },
                ];
                return false;
              } else {
                const _errs4 = errors;
                for (const key0 of Object.keys(data0)) {
                  if (!(key0 === "id" || key0 === "name" || key0 === "role" || key0 === "tags")) {
                    validate27.errors = [
                      {
                        instancePath: instancePath + "/" + i0,
                        schemaPath: "apixa-contract:/schemas/Item/additionalProperties",
                        keyword: "additionalProperties",
                        params: { additionalProperty: key0 },
                        message: "must NOT have additional properties",
                      },
                    ];
                    return false;
                    break;
                  }
                }
                if (_errs4 === errors) {
                  if (data0.id !== void 0 && func0.call(data0, "id")) {
                    let data1 = data0.id;
                    const _errs5 = errors;
                    if (!(
                      typeof data1 == "number" &&
                      !(data1 % 1) &&
                      !isNaN(data1) &&
                      isFinite(data1)
                    )) {
                      validate27.errors = [
                        {
                          instancePath: instancePath + "/" + i0 + "/id",
                          schemaPath: "apixa-contract:/schemas/Item/properties/id/type",
                          keyword: "type",
                          params: { type: "integer" },
                          message: "must be integer",
                        },
                      ];
                      return false;
                    }
                    var valid2 = _errs5 === errors;
                  } else {
                    var valid2 = true;
                  }
                  if (valid2) {
                    if (data0.name !== void 0 && func0.call(data0, "name")) {
                      let data2 = data0.name;
                      const _errs7 = errors;
                      if (errors === _errs7) {
                        if (typeof data2 === "string") {
                          if (func63(data2) > 100) {
                            validate27.errors = [
                              {
                                instancePath: instancePath + "/" + i0 + "/name",
                                schemaPath:
                                  "apixa-contract:/schemas/Item/properties/name/maxLength",
                                keyword: "maxLength",
                                params: { limit: 100 },
                                message: "must NOT have more than 100 characters",
                              },
                            ];
                            return false;
                          }
                        } else {
                          validate27.errors = [
                            {
                              instancePath: instancePath + "/" + i0 + "/name",
                              schemaPath: "apixa-contract:/schemas/Item/properties/name/type",
                              keyword: "type",
                              params: { type: "string" },
                              message: "must be string",
                            },
                          ];
                          return false;
                        }
                      }
                      var valid2 = _errs7 === errors;
                    } else {
                      var valid2 = true;
                    }
                    if (valid2) {
                      if (data0.role !== void 0 && func0.call(data0, "role")) {
                        let data3 = data0.role;
                        const _errs9 = errors;
                        if (!(data3 === "admin" || data3 === "member")) {
                          validate27.errors = [
                            {
                              instancePath: instancePath + "/" + i0 + "/role",
                              schemaPath: "apixa-contract:/schemas/Item/properties/role/enum",
                              keyword: "enum",
                              params: { allowedValues: schema32.properties.role.enum },
                              message: "must be equal to one of the allowed values",
                            },
                          ];
                          return false;
                        }
                        var valid2 = _errs9 === errors;
                      } else {
                        var valid2 = true;
                      }
                      if (valid2) {
                        if (data0.tags !== void 0 && func0.call(data0, "tags")) {
                          let data4 = data0.tags;
                          const _errs10 = errors;
                          if (errors === _errs10) {
                            if (Array.isArray(data4)) {
                              if (data4.length > 5) {
                                validate27.errors = [
                                  {
                                    instancePath: instancePath + "/" + i0 + "/tags",
                                    schemaPath:
                                      "apixa-contract:/schemas/Item/properties/tags/maxItems",
                                    keyword: "maxItems",
                                    params: { limit: 5 },
                                    message: "must NOT have more than 5 items",
                                  },
                                ];
                                return false;
                              } else {
                                var valid3 = true;
                                const len1 = data4.length;
                                for (let i1 = 0; i1 < len1; i1++) {
                                  let data5 = data4[i1];
                                  const _errs12 = errors;
                                  if (errors === _errs12) {
                                    if (typeof data5 === "string") {
                                      if (func63(data5) > 20) {
                                        validate27.errors = [
                                          {
                                            instancePath: instancePath + "/" + i0 + "/tags/" + i1,
                                            schemaPath:
                                              "apixa-contract:/schemas/Item/properties/tags/items/maxLength",
                                            keyword: "maxLength",
                                            params: { limit: 20 },
                                            message: "must NOT have more than 20 characters",
                                          },
                                        ];
                                        return false;
                                      }
                                    } else {
                                      validate27.errors = [
                                        {
                                          instancePath: instancePath + "/" + i0 + "/tags/" + i1,
                                          schemaPath:
                                            "apixa-contract:/schemas/Item/properties/tags/items/type",
                                          keyword: "type",
                                          params: { type: "string" },
                                          message: "must be string",
                                        },
                                      ];
                                      return false;
                                    }
                                  }
                                  var valid3 = _errs12 === errors;
                                  if (!valid3) {
                                    break;
                                  }
                                }
                                if (valid3) {
                                  let i2 = data4.length;
                                  let j0;
                                  if (i2 > 1) {
                                    const indices0 = {};
                                    for (; i2--;) {
                                      let item0 = data4[i2];
                                      if (typeof item0 !== "string") {
                                        continue;
                                      }
                                      if (typeof indices0[item0] == "number") {
                                        j0 = indices0[item0];
                                        validate27.errors = [
                                          {
                                            instancePath: instancePath + "/" + i0 + "/tags",
                                            schemaPath:
                                              "apixa-contract:/schemas/Item/properties/tags/uniqueItems",
                                            keyword: "uniqueItems",
                                            params: { i: i2, j: j0 },
                                            message:
                                              "must NOT have duplicate items (items ## " +
                                              j0 +
                                              " and " +
                                              i2 +
                                              " are identical)",
                                          },
                                        ];
                                        return false;
                                        break;
                                      }
                                      indices0[item0] = i2;
                                    }
                                  }
                                }
                              }
                            } else {
                              validate27.errors = [
                                {
                                  instancePath: instancePath + "/" + i0 + "/tags",
                                  schemaPath: "apixa-contract:/schemas/Item/properties/tags/type",
                                  keyword: "type",
                                  params: { type: "array" },
                                  message: "must be array",
                                },
                              ];
                              return false;
                            }
                          }
                          var valid2 = _errs10 === errors;
                        } else {
                          var valid2 = true;
                        }
                      }
                    }
                  }
                }
              }
            } else {
              validate27.errors = [
                {
                  instancePath: instancePath + "/" + i0,
                  schemaPath: "apixa-contract:/schemas/Item/type",
                  keyword: "type",
                  params: { type: "object" },
                  message: "must be object",
                },
              ];
              return false;
            }
          }
          var valid0 = _errs1 === errors;
          if (!valid0) {
            break;
          }
        }
      }
    } else {
      validate27.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "array" },
          message: "must be array",
        },
      ];
      return false;
    }
  }
  validate27.errors = vErrors;
  return errors === 0;
}
validate27.evaluated = { items: true, dynamicProps: false, dynamicItems: false };
var listItems_query = validate28;
function validate28(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate28.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      if (data.limit !== void 0 && func0.call(data, "limit")) {
        let data0 = data.limit;
        const _errs1 = errors;
        if (!(typeof data0 == "number" && !(data0 % 1) && !isNaN(data0) && isFinite(data0))) {
          validate28.errors = [
            {
              instancePath: instancePath + "/limit",
              schemaPath: "#/properties/limit/type",
              keyword: "type",
              params: { type: "integer" },
              message: "must be integer",
            },
          ];
          return false;
        }
        if (errors === _errs1) {
          if (typeof data0 == "number" && isFinite(data0)) {
            if (data0 > 50 || isNaN(data0)) {
              validate28.errors = [
                {
                  instancePath: instancePath + "/limit",
                  schemaPath: "#/properties/limit/maximum",
                  keyword: "maximum",
                  params: { comparison: "<=", limit: 50 },
                  message: "must be <= 50",
                },
              ];
              return false;
            } else {
              if (data0 < 1 || isNaN(data0)) {
                validate28.errors = [
                  {
                    instancePath: instancePath + "/limit",
                    schemaPath: "#/properties/limit/minimum",
                    keyword: "minimum",
                    params: { comparison: ">=", limit: 1 },
                    message: "must be >= 1",
                  },
                ];
                return false;
              }
            }
          }
        }
      }
    } else {
      validate28.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate28.errors = vErrors;
  return errors === 0;
}
validate28.evaluated = { props: { limit: true }, dynamicProps: false, dynamicItems: false };
var listItems_response = validate29;
function validate29(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate29.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (Array.isArray(data)) {
      if (data.length > 1e3) {
        validate29.errors = [
          {
            instancePath,
            schemaPath: "#/maxItems",
            keyword: "maxItems",
            params: { limit: 1e3 },
            message: "must NOT have more than 1000 items",
          },
        ];
        return false;
      } else {
        var valid0 = true;
        const len0 = data.length;
        for (let i0 = 0; i0 < len0; i0++) {
          let data0 = data[i0];
          const _errs1 = errors;
          const _errs2 = errors;
          if (errors === _errs2) {
            if (data0 && typeof data0 == "object" && !Array.isArray(data0)) {
              let missing0;
              if (
                ((data0.id === void 0 || !func0.call(data0, "id")) && (missing0 = "id")) ||
                ((data0.name === void 0 || !func0.call(data0, "name")) && (missing0 = "name")) ||
                ((data0.role === void 0 || !func0.call(data0, "role")) && (missing0 = "role"))
              ) {
                validate29.errors = [
                  {
                    instancePath: instancePath + "/" + i0,
                    schemaPath: "apixa-contract:/schemas/Item/required",
                    keyword: "required",
                    params: { missingProperty: missing0 },
                    message: "must have required property '" + missing0 + "'",
                  },
                ];
                return false;
              } else {
                const _errs4 = errors;
                for (const key0 of Object.keys(data0)) {
                  if (!(key0 === "id" || key0 === "name" || key0 === "role" || key0 === "tags")) {
                    validate29.errors = [
                      {
                        instancePath: instancePath + "/" + i0,
                        schemaPath: "apixa-contract:/schemas/Item/additionalProperties",
                        keyword: "additionalProperties",
                        params: { additionalProperty: key0 },
                        message: "must NOT have additional properties",
                      },
                    ];
                    return false;
                    break;
                  }
                }
                if (_errs4 === errors) {
                  if (data0.id !== void 0 && func0.call(data0, "id")) {
                    let data1 = data0.id;
                    const _errs5 = errors;
                    if (!(
                      typeof data1 == "number" &&
                      !(data1 % 1) &&
                      !isNaN(data1) &&
                      isFinite(data1)
                    )) {
                      validate29.errors = [
                        {
                          instancePath: instancePath + "/" + i0 + "/id",
                          schemaPath: "apixa-contract:/schemas/Item/properties/id/type",
                          keyword: "type",
                          params: { type: "integer" },
                          message: "must be integer",
                        },
                      ];
                      return false;
                    }
                    var valid2 = _errs5 === errors;
                  } else {
                    var valid2 = true;
                  }
                  if (valid2) {
                    if (data0.name !== void 0 && func0.call(data0, "name")) {
                      let data2 = data0.name;
                      const _errs7 = errors;
                      if (errors === _errs7) {
                        if (typeof data2 === "string") {
                          if (func63(data2) > 100) {
                            validate29.errors = [
                              {
                                instancePath: instancePath + "/" + i0 + "/name",
                                schemaPath:
                                  "apixa-contract:/schemas/Item/properties/name/maxLength",
                                keyword: "maxLength",
                                params: { limit: 100 },
                                message: "must NOT have more than 100 characters",
                              },
                            ];
                            return false;
                          }
                        } else {
                          validate29.errors = [
                            {
                              instancePath: instancePath + "/" + i0 + "/name",
                              schemaPath: "apixa-contract:/schemas/Item/properties/name/type",
                              keyword: "type",
                              params: { type: "string" },
                              message: "must be string",
                            },
                          ];
                          return false;
                        }
                      }
                      var valid2 = _errs7 === errors;
                    } else {
                      var valid2 = true;
                    }
                    if (valid2) {
                      if (data0.role !== void 0 && func0.call(data0, "role")) {
                        let data3 = data0.role;
                        const _errs9 = errors;
                        if (!(data3 === "admin" || data3 === "member")) {
                          validate29.errors = [
                            {
                              instancePath: instancePath + "/" + i0 + "/role",
                              schemaPath: "apixa-contract:/schemas/Item/properties/role/enum",
                              keyword: "enum",
                              params: { allowedValues: schema32.properties.role.enum },
                              message: "must be equal to one of the allowed values",
                            },
                          ];
                          return false;
                        }
                        var valid2 = _errs9 === errors;
                      } else {
                        var valid2 = true;
                      }
                      if (valid2) {
                        if (data0.tags !== void 0 && func0.call(data0, "tags")) {
                          let data4 = data0.tags;
                          const _errs10 = errors;
                          if (errors === _errs10) {
                            if (Array.isArray(data4)) {
                              if (data4.length > 5) {
                                validate29.errors = [
                                  {
                                    instancePath: instancePath + "/" + i0 + "/tags",
                                    schemaPath:
                                      "apixa-contract:/schemas/Item/properties/tags/maxItems",
                                    keyword: "maxItems",
                                    params: { limit: 5 },
                                    message: "must NOT have more than 5 items",
                                  },
                                ];
                                return false;
                              } else {
                                var valid3 = true;
                                const len1 = data4.length;
                                for (let i1 = 0; i1 < len1; i1++) {
                                  let data5 = data4[i1];
                                  const _errs12 = errors;
                                  if (errors === _errs12) {
                                    if (typeof data5 === "string") {
                                      if (func63(data5) > 20) {
                                        validate29.errors = [
                                          {
                                            instancePath: instancePath + "/" + i0 + "/tags/" + i1,
                                            schemaPath:
                                              "apixa-contract:/schemas/Item/properties/tags/items/maxLength",
                                            keyword: "maxLength",
                                            params: { limit: 20 },
                                            message: "must NOT have more than 20 characters",
                                          },
                                        ];
                                        return false;
                                      }
                                    } else {
                                      validate29.errors = [
                                        {
                                          instancePath: instancePath + "/" + i0 + "/tags/" + i1,
                                          schemaPath:
                                            "apixa-contract:/schemas/Item/properties/tags/items/type",
                                          keyword: "type",
                                          params: { type: "string" },
                                          message: "must be string",
                                        },
                                      ];
                                      return false;
                                    }
                                  }
                                  var valid3 = _errs12 === errors;
                                  if (!valid3) {
                                    break;
                                  }
                                }
                                if (valid3) {
                                  let i2 = data4.length;
                                  let j0;
                                  if (i2 > 1) {
                                    const indices0 = {};
                                    for (; i2--;) {
                                      let item0 = data4[i2];
                                      if (typeof item0 !== "string") {
                                        continue;
                                      }
                                      if (typeof indices0[item0] == "number") {
                                        j0 = indices0[item0];
                                        validate29.errors = [
                                          {
                                            instancePath: instancePath + "/" + i0 + "/tags",
                                            schemaPath:
                                              "apixa-contract:/schemas/Item/properties/tags/uniqueItems",
                                            keyword: "uniqueItems",
                                            params: { i: i2, j: j0 },
                                            message:
                                              "must NOT have duplicate items (items ## " +
                                              j0 +
                                              " and " +
                                              i2 +
                                              " are identical)",
                                          },
                                        ];
                                        return false;
                                        break;
                                      }
                                      indices0[item0] = i2;
                                    }
                                  }
                                }
                              }
                            } else {
                              validate29.errors = [
                                {
                                  instancePath: instancePath + "/" + i0 + "/tags",
                                  schemaPath: "apixa-contract:/schemas/Item/properties/tags/type",
                                  keyword: "type",
                                  params: { type: "array" },
                                  message: "must be array",
                                },
                              ];
                              return false;
                            }
                          }
                          var valid2 = _errs10 === errors;
                        } else {
                          var valid2 = true;
                        }
                      }
                    }
                  }
                }
              }
            } else {
              validate29.errors = [
                {
                  instancePath: instancePath + "/" + i0,
                  schemaPath: "apixa-contract:/schemas/Item/type",
                  keyword: "type",
                  params: { type: "object" },
                  message: "must be object",
                },
              ];
              return false;
            }
          }
          var valid0 = _errs1 === errors;
          if (!valid0) {
            break;
          }
        }
      }
    } else {
      validate29.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "array" },
          message: "must be array",
        },
      ];
      return false;
    }
  }
  validate29.errors = vErrors;
  return errors === 0;
}
validate29.evaluated = { items: true, dynamicProps: false, dynamicItems: false };
var createItem_query = validate30;
function validate30(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate30.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if ((data.limit === void 0 || !func0.call(data, "limit")) && (missing0 = "limit")) {
        validate30.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        if (data.limit !== void 0 && func0.call(data, "limit")) {
          let data0 = data.limit;
          const _errs1 = errors;
          if (!(typeof data0 == "number" && !(data0 % 1) && !isNaN(data0) && isFinite(data0))) {
            validate30.errors = [
              {
                instancePath: instancePath + "/limit",
                schemaPath: "#/properties/limit/type",
                keyword: "type",
                params: { type: "integer" },
                message: "must be integer",
              },
            ];
            return false;
          }
          if (errors === _errs1) {
            if (typeof data0 == "number" && isFinite(data0)) {
              if (data0 > 50 || isNaN(data0)) {
                validate30.errors = [
                  {
                    instancePath: instancePath + "/limit",
                    schemaPath: "#/properties/limit/maximum",
                    keyword: "maximum",
                    params: { comparison: "<=", limit: 50 },
                    message: "must be <= 50",
                  },
                ];
                return false;
              } else {
                if (data0 < 1 || isNaN(data0)) {
                  validate30.errors = [
                    {
                      instancePath: instancePath + "/limit",
                      schemaPath: "#/properties/limit/minimum",
                      keyword: "minimum",
                      params: { comparison: ">=", limit: 1 },
                      message: "must be >= 1",
                    },
                  ];
                  return false;
                }
              }
            }
          }
        }
      }
    } else {
      validate30.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate30.errors = vErrors;
  return errors === 0;
}
validate30.evaluated = { props: { limit: true }, dynamicProps: false, dynamicItems: false };
var headItems_query = validate31;
function validate31(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate31.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if ((data.limit === void 0 || !func0.call(data, "limit")) && (missing0 = "limit")) {
        validate31.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        if (data.limit !== void 0 && func0.call(data, "limit")) {
          let data0 = data.limit;
          const _errs1 = errors;
          if (!(typeof data0 == "number" && !(data0 % 1) && !isNaN(data0) && isFinite(data0))) {
            validate31.errors = [
              {
                instancePath: instancePath + "/limit",
                schemaPath: "#/properties/limit/type",
                keyword: "type",
                params: { type: "integer" },
                message: "must be integer",
              },
            ];
            return false;
          }
          if (errors === _errs1) {
            if (typeof data0 == "number" && isFinite(data0)) {
              if (data0 > 50 || isNaN(data0)) {
                validate31.errors = [
                  {
                    instancePath: instancePath + "/limit",
                    schemaPath: "#/properties/limit/maximum",
                    keyword: "maximum",
                    params: { comparison: "<=", limit: 50 },
                    message: "must be <= 50",
                  },
                ];
                return false;
              } else {
                if (data0 < 1 || isNaN(data0)) {
                  validate31.errors = [
                    {
                      instancePath: instancePath + "/limit",
                      schemaPath: "#/properties/limit/minimum",
                      keyword: "minimum",
                      params: { comparison: ">=", limit: 1 },
                      message: "must be >= 1",
                    },
                  ];
                  return false;
                }
              }
            }
          }
        }
      }
    } else {
      validate31.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate31.errors = vErrors;
  return errors === 0;
}
validate31.evaluated = { props: { limit: true }, dynamicProps: false, dynamicItems: false };
var searchItems_query = validate32;
function validate32(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate32.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if ((data.q === void 0 || !func0.call(data, "q")) && (missing0 = "q")) {
        validate32.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        if (data.q !== void 0 && func0.call(data, "q")) {
          let data0 = data.q;
          const _errs1 = errors;
          if (errors === _errs1) {
            if (typeof data0 === "string") {
              if (func63(data0) > 100) {
                validate32.errors = [
                  {
                    instancePath: instancePath + "/q",
                    schemaPath: "#/properties/q/maxLength",
                    keyword: "maxLength",
                    params: { limit: 100 },
                    message: "must NOT have more than 100 characters",
                  },
                ];
                return false;
              } else {
                if (func63(data0) < 1) {
                  validate32.errors = [
                    {
                      instancePath: instancePath + "/q",
                      schemaPath: "#/properties/q/minLength",
                      keyword: "minLength",
                      params: { limit: 1 },
                      message: "must NOT have fewer than 1 characters",
                    },
                  ];
                  return false;
                }
              }
            } else {
              validate32.errors = [
                {
                  instancePath: instancePath + "/q",
                  schemaPath: "#/properties/q/type",
                  keyword: "type",
                  params: { type: "string" },
                  message: "must be string",
                },
              ];
              return false;
            }
          }
        }
      }
    } else {
      validate32.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate32.errors = vErrors;
  return errors === 0;
}
validate32.evaluated = { props: { q: true }, dynamicProps: false, dynamicItems: false };
var readRole_response = validate33;
var schema48 = { enum: ["admin", "member"] };
function validate33(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate33.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (!(data === "admin" || data === "member")) {
    validate33.errors = [
      {
        instancePath,
        schemaPath: "apixa-contract:/schemas/Item#/properties/role/enum",
        keyword: "enum",
        params: { allowedValues: schema48.enum },
        message: "must be equal to one of the allowed values",
      },
    ];
    return false;
  }
  validate33.errors = vErrors;
  return errors === 0;
}
validate33.evaluated = { dynamicProps: false, dynamicItems: false };
var tagItem_body = validate34;
function validate34(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate34.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if ((data.tag === void 0 || !func0.call(data, "tag")) && (missing0 = "tag")) {
        validate34.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        const _errs1 = errors;
        for (const key0 of Object.keys(data)) {
          if (!(key0 === "tag")) {
            validate34.errors = [
              {
                instancePath,
                schemaPath: "#/additionalProperties",
                keyword: "additionalProperties",
                params: { additionalProperty: key0 },
                message: "must NOT have additional properties",
              },
            ];
            return false;
            break;
          }
        }
        if (_errs1 === errors) {
          if (data.tag !== void 0 && func0.call(data, "tag")) {
            let data0 = data.tag;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (typeof data0 === "string") {
                if (func63(data0) > 20) {
                  validate34.errors = [
                    {
                      instancePath: instancePath + "/tag",
                      schemaPath: "#/properties/tag/maxLength",
                      keyword: "maxLength",
                      params: { limit: 20 },
                      message: "must NOT have more than 20 characters",
                    },
                  ];
                  return false;
                }
              } else {
                validate34.errors = [
                  {
                    instancePath: instancePath + "/tag",
                    schemaPath: "#/properties/tag/type",
                    keyword: "type",
                    params: { type: "string" },
                    message: "must be string",
                  },
                ];
                return false;
              }
            }
          }
        }
      }
    } else {
      validate34.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate34.errors = vErrors;
  return errors === 0;
}
validate34.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var tagItem_response = validate35;
function validate35(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate35.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  if (errors === 0) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if ((data.ok === void 0 || !func0.call(data, "ok")) && (missing0 = "ok")) {
        validate35.errors = [
          {
            instancePath,
            schemaPath: "#/required",
            keyword: "required",
            params: { missingProperty: missing0 },
            message: "must have required property '" + missing0 + "'",
          },
        ];
        return false;
      } else {
        const _errs1 = errors;
        for (const key0 of Object.keys(data)) {
          if (!(key0 === "ok")) {
            validate35.errors = [
              {
                instancePath,
                schemaPath: "#/additionalProperties",
                keyword: "additionalProperties",
                params: { additionalProperty: key0 },
                message: "must NOT have additional properties",
              },
            ];
            return false;
            break;
          }
        }
        if (_errs1 === errors) {
          if (data.ok !== void 0 && func0.call(data, "ok")) {
            if (typeof data.ok !== "boolean") {
              validate35.errors = [
                {
                  instancePath: instancePath + "/ok",
                  schemaPath: "#/properties/ok/type",
                  keyword: "type",
                  params: { type: "boolean" },
                  message: "must be boolean",
                },
              ];
              return false;
            }
          }
        }
      }
    } else {
      validate35.errors = [
        {
          instancePath,
          schemaPath: "#/type",
          keyword: "type",
          params: { type: "object" },
          message: "must be object",
        },
      ];
      return false;
    }
  }
  validate35.errors = vErrors;
  return errors === 0;
}
validate35.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var items_error = validate36;
function validate36(
  data,
  { instancePath = "", parentData, parentDataProperty, rootData = data, dynamicAnchors = {} } = {},
) {
  let vErrors = null;
  let errors = 0;
  const evaluated0 = validate36.evaluated;
  if (evaluated0.dynamicProps) {
    evaluated0.props = void 0;
  }
  if (evaluated0.dynamicItems) {
    evaluated0.items = void 0;
  }
  const _errs0 = errors;
  let valid0 = false;
  const _errs1 = errors;
  const _errs2 = errors;
  if (errors === _errs2) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if (
        ((data.code === void 0 || !func0.call(data, "code")) && (missing0 = "code")) ||
        ((data.message === void 0 || !func0.call(data, "message")) && (missing0 = "message"))
      ) {
        const err0 = {
          instancePath,
          schemaPath: "apixa-contract:/schemas/ApiError/required",
          keyword: "required",
          params: { missingProperty: missing0 },
          message: "must have required property '" + missing0 + "'",
        };
        if (vErrors === null) {
          vErrors = [err0];
        } else {
          vErrors.push(err0);
        }
        errors++;
      } else {
        const _errs4 = errors;
        for (const key0 of Object.keys(data)) {
          if (!(key0 === "code" || key0 === "message")) {
            const err1 = {
              instancePath,
              schemaPath: "apixa-contract:/schemas/ApiError/additionalProperties",
              keyword: "additionalProperties",
              params: { additionalProperty: key0 },
              message: "must NOT have additional properties",
            };
            if (vErrors === null) {
              vErrors = [err1];
            } else {
              vErrors.push(err1);
            }
            errors++;
            break;
          }
        }
        if (_errs4 === errors) {
          if (data.code !== void 0 && func0.call(data, "code")) {
            let data0 = data.code;
            const _errs5 = errors;
            if (errors === _errs5) {
              if (typeof data0 === "string") {
                if (func63(data0) > 40) {
                  const err2 = {
                    instancePath: instancePath + "/code",
                    schemaPath: "apixa-contract:/schemas/ApiError/properties/code/maxLength",
                    keyword: "maxLength",
                    params: { limit: 40 },
                    message: "must NOT have more than 40 characters",
                  };
                  if (vErrors === null) {
                    vErrors = [err2];
                  } else {
                    vErrors.push(err2);
                  }
                  errors++;
                }
              } else {
                const err3 = {
                  instancePath: instancePath + "/code",
                  schemaPath: "apixa-contract:/schemas/ApiError/properties/code/type",
                  keyword: "type",
                  params: { type: "string" },
                  message: "must be string",
                };
                if (vErrors === null) {
                  vErrors = [err3];
                } else {
                  vErrors.push(err3);
                }
                errors++;
              }
            }
            var valid2 = _errs5 === errors;
          } else {
            var valid2 = true;
          }
          if (valid2) {
            if (data.message !== void 0 && func0.call(data, "message")) {
              let data1 = data.message;
              const _errs7 = errors;
              if (errors === _errs7) {
                if (typeof data1 === "string") {
                  if (func63(data1) > 500) {
                    const err4 = {
                      instancePath: instancePath + "/message",
                      schemaPath: "apixa-contract:/schemas/ApiError/properties/message/maxLength",
                      keyword: "maxLength",
                      params: { limit: 500 },
                      message: "must NOT have more than 500 characters",
                    };
                    if (vErrors === null) {
                      vErrors = [err4];
                    } else {
                      vErrors.push(err4);
                    }
                    errors++;
                  }
                } else {
                  const err5 = {
                    instancePath: instancePath + "/message",
                    schemaPath: "apixa-contract:/schemas/ApiError/properties/message/type",
                    keyword: "type",
                    params: { type: "string" },
                    message: "must be string",
                  };
                  if (vErrors === null) {
                    vErrors = [err5];
                  } else {
                    vErrors.push(err5);
                  }
                  errors++;
                }
              }
              var valid2 = _errs7 === errors;
            } else {
              var valid2 = true;
            }
          }
        }
      }
    } else {
      const err6 = {
        instancePath,
        schemaPath: "apixa-contract:/schemas/ApiError/type",
        keyword: "type",
        params: { type: "object" },
        message: "must be object",
      };
      if (vErrors === null) {
        vErrors = [err6];
      } else {
        vErrors.push(err6);
      }
      errors++;
    }
  }
  var _valid0 = _errs1 === errors;
  valid0 = valid0 || _valid0;
  if (_valid0) {
    var props0 = true;
  }
  const _errs9 = errors;
  const _errs10 = errors;
  if (errors === _errs10) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing1;
      if (
        ((data.title === void 0 || !func0.call(data, "title")) && (missing1 = "title")) ||
        ((data.status === void 0 || !func0.call(data, "status")) && (missing1 = "status"))
      ) {
        const err7 = {
          instancePath,
          schemaPath: "apixa-contract:/schemas/Problem/required",
          keyword: "required",
          params: { missingProperty: missing1 },
          message: "must have required property '" + missing1 + "'",
        };
        if (vErrors === null) {
          vErrors = [err7];
        } else {
          vErrors.push(err7);
        }
        errors++;
      } else {
        if (data.status !== void 0 && func0.call(data, "status")) {
          let data2 = data.status;
          const _errs12 = errors;
          if (!(typeof data2 == "number" && !(data2 % 1) && !isNaN(data2) && isFinite(data2))) {
            const err8 = {
              instancePath: instancePath + "/status",
              schemaPath: "apixa-contract:/schemas/Problem/properties/status/type",
              keyword: "type",
              params: { type: "integer" },
              message: "must be integer",
            };
            if (vErrors === null) {
              vErrors = [err8];
            } else {
              vErrors.push(err8);
            }
            errors++;
          }
          var valid4 = _errs12 === errors;
        } else {
          var valid4 = true;
        }
        if (valid4) {
          if (data.title !== void 0 && func0.call(data, "title")) {
            let data3 = data.title;
            const _errs14 = errors;
            if (errors === _errs14) {
              if (typeof data3 === "string") {
                if (func63(data3) > 200) {
                  const err9 = {
                    instancePath: instancePath + "/title",
                    schemaPath: "apixa-contract:/schemas/Problem/properties/title/maxLength",
                    keyword: "maxLength",
                    params: { limit: 200 },
                    message: "must NOT have more than 200 characters",
                  };
                  if (vErrors === null) {
                    vErrors = [err9];
                  } else {
                    vErrors.push(err9);
                  }
                  errors++;
                }
              } else {
                const err10 = {
                  instancePath: instancePath + "/title",
                  schemaPath: "apixa-contract:/schemas/Problem/properties/title/type",
                  keyword: "type",
                  params: { type: "string" },
                  message: "must be string",
                };
                if (vErrors === null) {
                  vErrors = [err10];
                } else {
                  vErrors.push(err10);
                }
                errors++;
              }
            }
            var valid4 = _errs14 === errors;
          } else {
            var valid4 = true;
          }
        }
      }
    } else {
      const err11 = {
        instancePath,
        schemaPath: "apixa-contract:/schemas/Problem/type",
        keyword: "type",
        params: { type: "object" },
        message: "must be object",
      };
      if (vErrors === null) {
        vErrors = [err11];
      } else {
        vErrors.push(err11);
      }
      errors++;
    }
  }
  var _valid0 = _errs9 === errors;
  valid0 = valid0 || _valid0;
  if (_valid0) {
    if (props0 !== true) {
      props0 = props0 || {};
      props0.status = true;
      props0.title = true;
    }
  }
  const _errs16 = errors;
  if (errors === _errs16) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing2;
      if ((data.code === void 0 || !func0.call(data, "code")) && (missing2 = "code")) {
        const err12 = {
          instancePath,
          schemaPath: "#/anyOf/2/required",
          keyword: "required",
          params: { missingProperty: missing2 },
          message: "must have required property '" + missing2 + "'",
        };
        if (vErrors === null) {
          vErrors = [err12];
        } else {
          vErrors.push(err12);
        }
        errors++;
      } else {
        const _errs18 = errors;
        for (const key1 of Object.keys(data)) {
          if (!(key1 === "code")) {
            const err13 = {
              instancePath,
              schemaPath: "#/anyOf/2/additionalProperties",
              keyword: "additionalProperties",
              params: { additionalProperty: key1 },
              message: "must NOT have additional properties",
            };
            if (vErrors === null) {
              vErrors = [err13];
            } else {
              vErrors.push(err13);
            }
            errors++;
            break;
          }
        }
        if (_errs18 === errors) {
          if (data.code !== void 0 && func0.call(data, "code")) {
            let data4 = data.code;
            const _errs19 = errors;
            if (errors === _errs19) {
              if (typeof data4 === "string") {
                if (func63(data4) > 40) {
                  const err14 = {
                    instancePath: instancePath + "/code",
                    schemaPath: "#/anyOf/2/properties/code/maxLength",
                    keyword: "maxLength",
                    params: { limit: 40 },
                    message: "must NOT have more than 40 characters",
                  };
                  if (vErrors === null) {
                    vErrors = [err14];
                  } else {
                    vErrors.push(err14);
                  }
                  errors++;
                }
              } else {
                const err15 = {
                  instancePath: instancePath + "/code",
                  schemaPath: "#/anyOf/2/properties/code/type",
                  keyword: "type",
                  params: { type: "string" },
                  message: "must be string",
                };
                if (vErrors === null) {
                  vErrors = [err15];
                } else {
                  vErrors.push(err15);
                }
                errors++;
              }
            }
          }
        }
      }
    } else {
      const err16 = {
        instancePath,
        schemaPath: "#/anyOf/2/type",
        keyword: "type",
        params: { type: "object" },
        message: "must be object",
      };
      if (vErrors === null) {
        vErrors = [err16];
      } else {
        vErrors.push(err16);
      }
      errors++;
    }
  }
  var _valid0 = _errs16 === errors;
  valid0 = valid0 || _valid0;
  if (_valid0) {
    if (props0 !== true) {
      props0 = true;
    }
  }
  const _errs21 = errors;
  if (errors === _errs21) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing3;
      if ((data.reason === void 0 || !func0.call(data, "reason")) && (missing3 = "reason")) {
        const err17 = {
          instancePath,
          schemaPath: "#/anyOf/3/required",
          keyword: "required",
          params: { missingProperty: missing3 },
          message: "must have required property '" + missing3 + "'",
        };
        if (vErrors === null) {
          vErrors = [err17];
        } else {
          vErrors.push(err17);
        }
        errors++;
      } else {
        const _errs23 = errors;
        for (const key2 of Object.keys(data)) {
          if (!(key2 === "reason")) {
            const err18 = {
              instancePath,
              schemaPath: "#/anyOf/3/additionalProperties",
              keyword: "additionalProperties",
              params: { additionalProperty: key2 },
              message: "must NOT have additional properties",
            };
            if (vErrors === null) {
              vErrors = [err18];
            } else {
              vErrors.push(err18);
            }
            errors++;
            break;
          }
        }
        if (_errs23 === errors) {
          if (data.reason !== void 0 && func0.call(data, "reason")) {
            let data5 = data.reason;
            const _errs24 = errors;
            if (errors === _errs24) {
              if (typeof data5 === "string") {
                if (func63(data5) > 80) {
                  const err19 = {
                    instancePath: instancePath + "/reason",
                    schemaPath: "#/anyOf/3/properties/reason/maxLength",
                    keyword: "maxLength",
                    params: { limit: 80 },
                    message: "must NOT have more than 80 characters",
                  };
                  if (vErrors === null) {
                    vErrors = [err19];
                  } else {
                    vErrors.push(err19);
                  }
                  errors++;
                }
              } else {
                const err20 = {
                  instancePath: instancePath + "/reason",
                  schemaPath: "#/anyOf/3/properties/reason/type",
                  keyword: "type",
                  params: { type: "string" },
                  message: "must be string",
                };
                if (vErrors === null) {
                  vErrors = [err20];
                } else {
                  vErrors.push(err20);
                }
                errors++;
              }
            }
          }
        }
      }
    } else {
      const err21 = {
        instancePath,
        schemaPath: "#/anyOf/3/type",
        keyword: "type",
        params: { type: "object" },
        message: "must be object",
      };
      if (vErrors === null) {
        vErrors = [err21];
      } else {
        vErrors.push(err21);
      }
      errors++;
    }
  }
  var _valid0 = _errs21 === errors;
  valid0 = valid0 || _valid0;
  if (_valid0) {
    if (props0 !== true) {
      props0 = true;
    }
  }
  const _errs26 = errors;
  if (data !== null) {
    const err22 = {
      instancePath,
      schemaPath: "#/anyOf/4/type",
      keyword: "type",
      params: { type: "null" },
      message: "must be null",
    };
    if (vErrors === null) {
      vErrors = [err22];
    } else {
      vErrors.push(err22);
    }
    errors++;
  }
  var _valid0 = _errs26 === errors;
  valid0 = valid0 || _valid0;
  if (!valid0) {
    const err23 = {
      instancePath,
      schemaPath: "#/anyOf",
      keyword: "anyOf",
      params: {},
      message: "must match a schema in anyOf",
    };
    if (vErrors === null) {
      vErrors = [err23];
    } else {
      vErrors.push(err23);
    }
    errors++;
    validate36.errors = vErrors;
    return false;
  } else {
    errors = _errs0;
    if (vErrors !== null) {
      if (_errs0) {
        vErrors.length = _errs0;
      } else {
        vErrors = null;
      }
    }
  }
  validate36.errors = vErrors;
  evaluated0.props = props0;
  return errors === 0;
}
validate36.evaluated = { dynamicProps: true, dynamicItems: false };
export {
  ApiError,
  Item,
  NewItem,
  NewNote,
  Note,
  Problem,
  createItem_query,
  headItems_query,
  itemList,
  item_list,
  items_error,
  listItems_query,
  listItems_response,
  readRole_response,
  searchItems_query,
  tagItem_body,
  tagItem_response,
};
