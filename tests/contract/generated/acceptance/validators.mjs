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
var User_Account = validate20;
var schema31 = {
  type: "object",
  required: ["accountId", "name", "tier", "closedAt"],
  properties: {
    accountId: { type: "integer" },
    name: { type: "string", maxLength: 80 },
    tier: { $ref: "apixa-contract:/schemas/2nd-tier" },
    closedAt: { type: ["string", "null"], maxLength: 40 },
    nickname: { type: "string", maxLength: 80 },
  },
  additionalProperties: false,
  $id: "apixa-contract:/schemas/User.Account",
};
var schema32 = { type: "string", enum: ["free", "paid"], $id: "apixa-contract:/schemas/2nd-tier" };
var func0 = Object.prototype.hasOwnProperty;
var func66 = require_ucs2length().default;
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
        ((data.accountId === void 0 || !func0.call(data, "accountId")) &&
          (missing0 = "accountId")) ||
        ((data.name === void 0 || !func0.call(data, "name")) && (missing0 = "name")) ||
        ((data.tier === void 0 || !func0.call(data, "tier")) && (missing0 = "tier")) ||
        ((data.closedAt === void 0 || !func0.call(data, "closedAt")) && (missing0 = "closedAt"))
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
          if (!(
            key0 === "accountId" ||
            key0 === "name" ||
            key0 === "tier" ||
            key0 === "closedAt" ||
            key0 === "nickname"
          )) {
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
          if (data.accountId !== void 0 && func0.call(data, "accountId")) {
            let data0 = data.accountId;
            const _errs2 = errors;
            if (!(typeof data0 == "number" && !(data0 % 1) && !isNaN(data0) && isFinite(data0))) {
              validate20.errors = [
                {
                  instancePath: instancePath + "/accountId",
                  schemaPath: "#/properties/accountId/type",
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
                  if (func66(data1) > 80) {
                    validate20.errors = [
                      {
                        instancePath: instancePath + "/name",
                        schemaPath: "#/properties/name/maxLength",
                        keyword: "maxLength",
                        params: { limit: 80 },
                        message: "must NOT have more than 80 characters",
                      },
                    ];
                    return false;
                  }
                } else {
                  validate20.errors = [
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
              if (data.tier !== void 0 && func0.call(data, "tier")) {
                let data2 = data.tier;
                const _errs6 = errors;
                if (typeof data2 !== "string") {
                  validate20.errors = [
                    {
                      instancePath: instancePath + "/tier",
                      schemaPath: "apixa-contract:/schemas/2nd-tier/type",
                      keyword: "type",
                      params: { type: "string" },
                      message: "must be string",
                    },
                  ];
                  return false;
                }
                if (!(data2 === "free" || data2 === "paid")) {
                  validate20.errors = [
                    {
                      instancePath: instancePath + "/tier",
                      schemaPath: "apixa-contract:/schemas/2nd-tier/enum",
                      keyword: "enum",
                      params: { allowedValues: schema32.enum },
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
                if (data.closedAt !== void 0 && func0.call(data, "closedAt")) {
                  let data3 = data.closedAt;
                  const _errs9 = errors;
                  if (typeof data3 !== "string" && data3 !== null) {
                    validate20.errors = [
                      {
                        instancePath: instancePath + "/closedAt",
                        schemaPath: "#/properties/closedAt/type",
                        keyword: "type",
                        params: { type: schema31.properties.closedAt.type },
                        message: "must be string,null",
                      },
                    ];
                    return false;
                  }
                  if (errors === _errs9) {
                    if (typeof data3 === "string") {
                      if (func66(data3) > 40) {
                        validate20.errors = [
                          {
                            instancePath: instancePath + "/closedAt",
                            schemaPath: "#/properties/closedAt/maxLength",
                            keyword: "maxLength",
                            params: { limit: 40 },
                            message: "must NOT have more than 40 characters",
                          },
                        ];
                        return false;
                      }
                    }
                  }
                  var valid0 = _errs9 === errors;
                } else {
                  var valid0 = true;
                }
                if (valid0) {
                  if (data.nickname !== void 0 && func0.call(data, "nickname")) {
                    let data4 = data.nickname;
                    const _errs11 = errors;
                    if (errors === _errs11) {
                      if (typeof data4 === "string") {
                        if (func66(data4) > 80) {
                          validate20.errors = [
                            {
                              instancePath: instancePath + "/nickname",
                              schemaPath: "#/properties/nickname/maxLength",
                              keyword: "maxLength",
                              params: { limit: 80 },
                              message: "must NOT have more than 80 characters",
                            },
                          ];
                          return false;
                        }
                      } else {
                        validate20.errors = [
                          {
                            instancePath: instancePath + "/nickname",
                            schemaPath: "#/properties/nickname/type",
                            keyword: "type",
                            params: { type: "string" },
                            message: "must be string",
                          },
                        ];
                        return false;
                      }
                    }
                    var valid0 = _errs11 === errors;
                  } else {
                    var valid0 = true;
                  }
                }
              }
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
var New_Account = validate21;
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
      if ((data.name === void 0 || !func0.call(data, "name")) && (missing0 = "name")) {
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
          if (!(key0 === "name" || key0 === "tier")) {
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
          if (data.name !== void 0 && func0.call(data, "name")) {
            let data0 = data.name;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (typeof data0 === "string") {
                if (func66(data0) > 80) {
                  validate21.errors = [
                    {
                      instancePath: instancePath + "/name",
                      schemaPath: "#/properties/name/maxLength",
                      keyword: "maxLength",
                      params: { limit: 80 },
                      message: "must NOT have more than 80 characters",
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
            var valid0 = _errs2 === errors;
          } else {
            var valid0 = true;
          }
          if (valid0) {
            if (data.tier !== void 0 && func0.call(data, "tier")) {
              let data1 = data.tier;
              const _errs4 = errors;
              if (typeof data1 !== "string") {
                validate21.errors = [
                  {
                    instancePath: instancePath + "/tier",
                    schemaPath: "apixa-contract:/schemas/2nd-tier/type",
                    keyword: "type",
                    params: { type: "string" },
                    message: "must be string",
                  },
                ];
                return false;
              }
              if (!(data1 === "free" || data1 === "paid")) {
                validate21.errors = [
                  {
                    instancePath: instancePath + "/tier",
                    schemaPath: "apixa-contract:/schemas/2nd-tier/enum",
                    keyword: "enum",
                    params: { allowedValues: schema32.enum },
                    message: "must be equal to one of the allowed values",
                  },
                ];
                return false;
              }
              var valid0 = _errs4 === errors;
            } else {
              var valid0 = true;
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
var _2nd_tier = validate22;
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
  if (typeof data !== "string") {
    validate22.errors = [
      {
        instancePath,
        schemaPath: "#/type",
        keyword: "type",
        params: { type: "string" },
        message: "must be string",
      },
    ];
    return false;
  }
  if (!(data === "free" || data === "paid")) {
    validate22.errors = [
      {
        instancePath,
        schemaPath: "#/enum",
        keyword: "enum",
        params: { allowedValues: schema32.enum },
        message: "must be equal to one of the allowed values",
      },
    ];
    return false;
  }
  validate22.errors = vErrors;
  return errors === 0;
}
validate22.evaluated = { dynamicProps: false, dynamicItems: false };
var class_ = validate23;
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
      if ((data.code === void 0 || !func0.call(data, "code")) && (missing0 = "code")) {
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
          if (!(key0 === "code")) {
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
          if (data.code !== void 0 && func0.call(data, "code")) {
            let data0 = data.code;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (typeof data0 === "string") {
                if (func66(data0) > 40) {
                  validate23.errors = [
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
                validate23.errors = [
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
var S_ = validate24;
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
      if ((data.pair === void 0 || !func0.call(data, "pair")) && (missing0 = "pair")) {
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
          if (!(key0 === "pair")) {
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
          if (data.pair !== void 0 && func0.call(data, "pair")) {
            let data0 = data.pair;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (Array.isArray(data0)) {
                if (data0.length < 2) {
                  validate24.errors = [
                    {
                      instancePath: instancePath + "/pair",
                      schemaPath: "#/properties/pair/minItems",
                      keyword: "minItems",
                      params: { limit: 2 },
                      message: "must NOT have fewer than 2 items",
                    },
                  ];
                  return false;
                } else {
                  const len0 = data0.length;
                  if (len0 > 0) {
                    let data1 = data0[0];
                    const _errs4 = errors;
                    if (errors === _errs4) {
                      if (typeof data1 === "string") {
                        if (func66(data1) > 5) {
                          validate24.errors = [
                            {
                              instancePath: instancePath + "/pair/0",
                              schemaPath: "#/properties/pair/prefixItems/0/maxLength",
                              keyword: "maxLength",
                              params: { limit: 5 },
                              message: "must NOT have more than 5 characters",
                            },
                          ];
                          return false;
                        }
                      } else {
                        validate24.errors = [
                          {
                            instancePath: instancePath + "/pair/0",
                            schemaPath: "#/properties/pair/prefixItems/0/type",
                            keyword: "type",
                            params: { type: "string" },
                            message: "must be string",
                          },
                        ];
                        return false;
                      }
                    }
                    var valid1 = _errs4 === errors;
                  }
                  if (valid1) {
                    if (len0 > 1) {
                      let data2 = data0[1];
                      const _errs6 = errors;
                      if (!(
                        typeof data2 == "number" &&
                        !(data2 % 1) &&
                        !isNaN(data2) &&
                        isFinite(data2)
                      )) {
                        validate24.errors = [
                          {
                            instancePath: instancePath + "/pair/1",
                            schemaPath: "#/properties/pair/prefixItems/1/type",
                            keyword: "type",
                            params: { type: "integer" },
                            message: "must be integer",
                          },
                        ];
                        return false;
                      }
                      var valid1 = _errs6 === errors;
                    }
                    if (valid1) {
                      const len1 = data0.length;
                      if (!(len1 <= 2)) {
                        validate24.errors = [
                          {
                            instancePath: instancePath + "/pair",
                            schemaPath: "#/properties/pair/items",
                            keyword: "items",
                            params: { limit: 2 },
                            message: "must NOT have more than 2 items",
                          },
                        ];
                        return false;
                      }
                    }
                  }
                }
              } else {
                validate24.errors = [
                  {
                    instancePath: instancePath + "/pair",
                    schemaPath: "#/properties/pair/type",
                    keyword: "type",
                    params: { type: "array" },
                    message: "must be array",
                  },
                ];
                return false;
              }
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
var list_users_query = validate25;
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
      if (data.status !== void 0 && func0.call(data, "status")) {
        let data0 = data.status;
        const _errs1 = errors;
        if (errors === _errs1) {
          if (Array.isArray(data0)) {
            if (data0.length > 5) {
              validate25.errors = [
                {
                  instancePath: instancePath + "/status",
                  schemaPath: "#/properties/status/maxItems",
                  keyword: "maxItems",
                  params: { limit: 5 },
                  message: "must NOT have more than 5 items",
                },
              ];
              return false;
            } else {
              var valid1 = true;
              const len0 = data0.length;
              for (let i0 = 0; i0 < len0; i0++) {
                let data1 = data0[i0];
                const _errs3 = errors;
                if (errors === _errs3) {
                  if (typeof data1 === "string") {
                    if (func66(data1) > 10) {
                      validate25.errors = [
                        {
                          instancePath: instancePath + "/status/" + i0,
                          schemaPath: "#/properties/status/items/maxLength",
                          keyword: "maxLength",
                          params: { limit: 10 },
                          message: "must NOT have more than 10 characters",
                        },
                      ];
                      return false;
                    }
                  } else {
                    validate25.errors = [
                      {
                        instancePath: instancePath + "/status/" + i0,
                        schemaPath: "#/properties/status/items/type",
                        keyword: "type",
                        params: { type: "string" },
                        message: "must be string",
                      },
                    ];
                    return false;
                  }
                }
                var valid1 = _errs3 === errors;
                if (!valid1) {
                  break;
                }
              }
            }
          } else {
            validate25.errors = [
              {
                instancePath: instancePath + "/status",
                schemaPath: "#/properties/status/type",
                keyword: "type",
                params: { type: "array" },
                message: "must be array",
              },
            ];
            return false;
          }
        }
        var valid0 = _errs1 === errors;
      } else {
        var valid0 = true;
      }
      if (valid0) {
        if (data["page-size"] !== void 0 && func0.call(data, "page-size")) {
          let data2 = data["page-size"];
          const _errs5 = errors;
          if (!(typeof data2 == "number" && !(data2 % 1) && !isNaN(data2) && isFinite(data2))) {
            validate25.errors = [
              {
                instancePath: instancePath + "/page-size",
                schemaPath: "#/properties/page-size/type",
                keyword: "type",
                params: { type: "integer" },
                message: "must be integer",
              },
            ];
            return false;
          }
          if (errors === _errs5) {
            if (typeof data2 == "number" && isFinite(data2)) {
              if (data2 > 50 || isNaN(data2)) {
                validate25.errors = [
                  {
                    instancePath: instancePath + "/page-size",
                    schemaPath: "#/properties/page-size/maximum",
                    keyword: "maximum",
                    params: { comparison: "<=", limit: 50 },
                    message: "must be <= 50",
                  },
                ];
                return false;
              } else {
                if (data2 < 1 || isNaN(data2)) {
                  validate25.errors = [
                    {
                      instancePath: instancePath + "/page-size",
                      schemaPath: "#/properties/page-size/minimum",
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
          var valid0 = _errs5 === errors;
        } else {
          var valid0 = true;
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
  props: { status: true, "page-size": true },
  dynamicProps: false,
  dynamicItems: false,
};
var list_users_response = validate26;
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
      if (data.length > 50) {
        validate26.errors = [
          {
            instancePath,
            schemaPath: "#/maxItems",
            keyword: "maxItems",
            params: { limit: 50 },
            message: "must NOT have more than 50 items",
          },
        ];
        return false;
      } else {
        var valid0 = true;
        const len0 = data.length;
        for (let i0 = 0; i0 < len0; i0++) {
          const _errs1 = errors;
          if (
            !validate20(data[i0], {
              instancePath: instancePath + "/" + i0,
              parentData: data,
              parentDataProperty: i0,
              rootData,
              dynamicAnchors,
            })
          ) {
            vErrors = vErrors === null ? validate20.errors : vErrors.concat(validate20.errors);
            errors = vErrors.length;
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
var _2fa_note_body = validate28;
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
      const _errs1 = errors;
      for (const key0 of Object.keys(data)) {
        if (!(key0 === "text")) {
          validate28.errors = [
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
              if (func66(data0) > 100) {
                validate28.errors = [
                  {
                    instancePath: instancePath + "/text",
                    schemaPath: "#/properties/text/maxLength",
                    keyword: "maxLength",
                    params: { limit: 100 },
                    message: "must NOT have more than 100 characters",
                  },
                ];
                return false;
              }
            } else {
              validate28.errors = [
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
validate28.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var purge_notes_body = validate29;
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
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if ((data.before === void 0 || !func0.call(data, "before")) && (missing0 = "before")) {
        validate29.errors = [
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
          if (!(key0 === "before")) {
            validate29.errors = [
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
          if (data.before !== void 0 && func0.call(data, "before")) {
            let data0 = data.before;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (typeof data0 === "string") {
                if (func66(data0) > 30) {
                  validate29.errors = [
                    {
                      instancePath: instancePath + "/before",
                      schemaPath: "#/properties/before/maxLength",
                      keyword: "maxLength",
                      params: { limit: 30 },
                      message: "must NOT have more than 30 characters",
                    },
                  ];
                  return false;
                }
              } else {
                validate29.errors = [
                  {
                    instancePath: instancePath + "/before",
                    schemaPath: "#/properties/before/type",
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
      validate29.errors = [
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
  validate29.errors = vErrors;
  return errors === 0;
}
validate29.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var v1_list_things_response = validate30;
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
    if (Array.isArray(data)) {
      if (data.length > 50) {
        validate30.errors = [
          {
            instancePath,
            schemaPath: "#/maxItems",
            keyword: "maxItems",
            params: { limit: 50 },
            message: "must NOT have more than 50 items",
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
              if ((data0.pair === void 0 || !func0.call(data0, "pair")) && (missing0 = "pair")) {
                validate30.errors = [
                  {
                    instancePath: instancePath + "/" + i0,
                    schemaPath: "apixa-contract:/schemas/S/required",
                    keyword: "required",
                    params: { missingProperty: missing0 },
                    message: "must have required property '" + missing0 + "'",
                  },
                ];
                return false;
              } else {
                const _errs4 = errors;
                for (const key0 of Object.keys(data0)) {
                  if (!(key0 === "pair")) {
                    validate30.errors = [
                      {
                        instancePath: instancePath + "/" + i0,
                        schemaPath: "apixa-contract:/schemas/S/additionalProperties",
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
                  if (data0.pair !== void 0 && func0.call(data0, "pair")) {
                    let data1 = data0.pair;
                    const _errs5 = errors;
                    if (errors === _errs5) {
                      if (Array.isArray(data1)) {
                        if (data1.length < 2) {
                          validate30.errors = [
                            {
                              instancePath: instancePath + "/" + i0 + "/pair",
                              schemaPath: "apixa-contract:/schemas/S/properties/pair/minItems",
                              keyword: "minItems",
                              params: { limit: 2 },
                              message: "must NOT have fewer than 2 items",
                            },
                          ];
                          return false;
                        } else {
                          const len1 = data1.length;
                          if (len1 > 0) {
                            let data2 = data1[0];
                            const _errs7 = errors;
                            if (errors === _errs7) {
                              if (typeof data2 === "string") {
                                if (func66(data2) > 5) {
                                  validate30.errors = [
                                    {
                                      instancePath: instancePath + "/" + i0 + "/pair/0",
                                      schemaPath:
                                        "apixa-contract:/schemas/S/properties/pair/prefixItems/0/maxLength",
                                      keyword: "maxLength",
                                      params: { limit: 5 },
                                      message: "must NOT have more than 5 characters",
                                    },
                                  ];
                                  return false;
                                }
                              } else {
                                validate30.errors = [
                                  {
                                    instancePath: instancePath + "/" + i0 + "/pair/0",
                                    schemaPath:
                                      "apixa-contract:/schemas/S/properties/pair/prefixItems/0/type",
                                    keyword: "type",
                                    params: { type: "string" },
                                    message: "must be string",
                                  },
                                ];
                                return false;
                              }
                            }
                            var valid3 = _errs7 === errors;
                          }
                          if (valid3) {
                            if (len1 > 1) {
                              let data3 = data1[1];
                              const _errs9 = errors;
                              if (!(
                                typeof data3 == "number" &&
                                !(data3 % 1) &&
                                !isNaN(data3) &&
                                isFinite(data3)
                              )) {
                                validate30.errors = [
                                  {
                                    instancePath: instancePath + "/" + i0 + "/pair/1",
                                    schemaPath:
                                      "apixa-contract:/schemas/S/properties/pair/prefixItems/1/type",
                                    keyword: "type",
                                    params: { type: "integer" },
                                    message: "must be integer",
                                  },
                                ];
                                return false;
                              }
                              var valid3 = _errs9 === errors;
                            }
                            if (valid3) {
                              const len2 = data1.length;
                              if (!(len2 <= 2)) {
                                validate30.errors = [
                                  {
                                    instancePath: instancePath + "/" + i0 + "/pair",
                                    schemaPath: "apixa-contract:/schemas/S/properties/pair/items",
                                    keyword: "items",
                                    params: { limit: 2 },
                                    message: "must NOT have more than 2 items",
                                  },
                                ];
                                return false;
                              }
                            }
                          }
                        }
                      } else {
                        validate30.errors = [
                          {
                            instancePath: instancePath + "/" + i0 + "/pair",
                            schemaPath: "apixa-contract:/schemas/S/properties/pair/type",
                            keyword: "type",
                            params: { type: "array" },
                            message: "must be array",
                          },
                        ];
                        return false;
                      }
                    }
                  }
                }
              }
            } else {
              validate30.errors = [
                {
                  instancePath: instancePath + "/" + i0,
                  schemaPath: "apixa-contract:/schemas/S/type",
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
      validate30.errors = [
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
  validate30.errors = vErrors;
  return errors === 0;
}
validate30.evaluated = { items: true, dynamicProps: false, dynamicItems: false };
var user_create_error_409 = validate31;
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
      if ((data.taken === void 0 || !func0.call(data, "taken")) && (missing0 = "taken")) {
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
        const _errs1 = errors;
        for (const key0 of Object.keys(data)) {
          if (!(key0 === "taken")) {
            validate31.errors = [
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
          if (data.taken !== void 0 && func0.call(data, "taken")) {
            if (typeof data.taken !== "boolean") {
              validate31.errors = [
                {
                  instancePath: instancePath + "/taken",
                  schemaPath: "#/properties/taken/type",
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
validate31.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var empty_error_body = validate32;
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
  if (data !== null) {
    validate32.errors = [
      {
        instancePath,
        schemaPath: "#/type",
        keyword: "type",
        params: { type: "null" },
        message: "must be null",
      },
    ];
    return false;
  }
  validate32.errors = vErrors;
  return errors === 0;
}
validate32.evaluated = { dynamicProps: false, dynamicItems: false };
export {
  New_Account,
  S_,
  User_Account,
  _2fa_note_body,
  _2nd_tier,
  class_,
  empty_error_body,
  list_users_query,
  list_users_response,
  purge_notes_body,
  user_create_error_409,
  v1_list_things_response,
};
