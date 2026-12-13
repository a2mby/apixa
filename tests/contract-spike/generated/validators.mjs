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

// node_modules/ajv-formats/dist/formats.js
var require_formats = __commonJS({
  "node_modules/ajv-formats/dist/formats.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.formatNames = exports.fastFormats = exports.fullFormats = void 0;
    function fmtDef(validate, compare) {
      return { validate, compare };
    }
    exports.fullFormats = {
      // date: http://tools.ietf.org/html/rfc3339#section-5.6
      date: fmtDef(date, compareDate),
      // date-time: http://tools.ietf.org/html/rfc3339#section-5.6
      time: fmtDef(getTime(true), compareTime),
      "date-time": fmtDef(getDateTime(true), compareDateTime),
      "iso-time": fmtDef(getTime(), compareIsoTime),
      "iso-date-time": fmtDef(getDateTime(), compareIsoDateTime),
      // duration: https://tools.ietf.org/html/rfc3339#appendix-A
      duration: /^P(?!$)((\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+S)?)?|(\d+W)?)$/,
      uri,
      "uri-reference":
        /^(?:[a-z][a-z0-9+\-.]*:)?(?:\/?\/(?:(?:[a-z0-9\-._~!$&'()*+,;=:]|%[0-9a-f]{2})*@)?(?:\[(?:(?:(?:(?:[0-9a-f]{1,4}:){6}|::(?:[0-9a-f]{1,4}:){5}|(?:[0-9a-f]{1,4})?::(?:[0-9a-f]{1,4}:){4}|(?:(?:[0-9a-f]{1,4}:){0,1}[0-9a-f]{1,4})?::(?:[0-9a-f]{1,4}:){3}|(?:(?:[0-9a-f]{1,4}:){0,2}[0-9a-f]{1,4})?::(?:[0-9a-f]{1,4}:){2}|(?:(?:[0-9a-f]{1,4}:){0,3}[0-9a-f]{1,4})?::[0-9a-f]{1,4}:|(?:(?:[0-9a-f]{1,4}:){0,4}[0-9a-f]{1,4})?::)(?:[0-9a-f]{1,4}:[0-9a-f]{1,4}|(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?))|(?:(?:[0-9a-f]{1,4}:){0,5}[0-9a-f]{1,4})?::[0-9a-f]{1,4}|(?:(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4})?::)|[Vv][0-9a-f]+\.[a-z0-9\-._~!$&'()*+,;=:]+)\]|(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)|(?:[a-z0-9\-._~!$&'"()*+,;=]|%[0-9a-f]{2})*)(?::\d*)?(?:\/(?:[a-z0-9\-._~!$&'"()*+,;=:@]|%[0-9a-f]{2})*)*|\/(?:(?:[a-z0-9\-._~!$&'"()*+,;=:@]|%[0-9a-f]{2})+(?:\/(?:[a-z0-9\-._~!$&'"()*+,;=:@]|%[0-9a-f]{2})*)*)?|(?:[a-z0-9\-._~!$&'"()*+,;=:@]|%[0-9a-f]{2})+(?:\/(?:[a-z0-9\-._~!$&'"()*+,;=:@]|%[0-9a-f]{2})*)*)?(?:\?(?:[a-z0-9\-._~!$&'"()*+,;=:@/?]|%[0-9a-f]{2})*)?(?:#(?:[a-z0-9\-._~!$&'"()*+,;=:@/?]|%[0-9a-f]{2})*)?$/i,
      // uri-template: https://tools.ietf.org/html/rfc6570
      "uri-template":
        /^(?:(?:[^\x00-\x20"'<>%\\^`{|}]|%[0-9a-f]{2})|\{[+#./;?&=,!@|]?(?:[a-z0-9_]|%[0-9a-f]{2})+(?::[1-9][0-9]{0,3}|\*)?(?:,(?:[a-z0-9_]|%[0-9a-f]{2})+(?::[1-9][0-9]{0,3}|\*)?)*\})*$/i,
      // For the source: https://gist.github.com/dperini/729294
      // For test cases: https://mathiasbynens.be/demo/url-regex
      url: /^(?:https?|ftp):\/\/(?:\S+(?::\S*)?@)?(?:(?!(?:10|127)(?:\.\d{1,3}){3})(?!(?:169\.254|192\.168)(?:\.\d{1,3}){2})(?!172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2})(?:[1-9]\d?|1\d\d|2[01]\d|22[0-3])(?:\.(?:1?\d{1,2}|2[0-4]\d|25[0-5])){2}(?:\.(?:[1-9]\d?|1\d\d|2[0-4]\d|25[0-4]))|(?:(?:[a-z0-9\u{00a1}-\u{ffff}]+-)*[a-z0-9\u{00a1}-\u{ffff}]+)(?:\.(?:[a-z0-9\u{00a1}-\u{ffff}]+-)*[a-z0-9\u{00a1}-\u{ffff}]+)*(?:\.(?:[a-z\u{00a1}-\u{ffff}]{2,})))(?::\d{2,5})?(?:\/[^\s]*)?$/iu,
      email:
        /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i,
      hostname:
        /^(?=.{1,253}\.?$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[-0-9a-z]{0,61}[0-9a-z])?)*\.?$/i,
      // optimized https://www.safaribooksonline.com/library/view/regular-expressions-cookbook/9780596802837/ch07s16.html
      ipv4: /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/,
      ipv6: /^((([0-9a-f]{1,4}:){7}([0-9a-f]{1,4}|:))|(([0-9a-f]{1,4}:){6}(:[0-9a-f]{1,4}|((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})|:))|(([0-9a-f]{1,4}:){5}(((:[0-9a-f]{1,4}){1,2})|:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})|:))|(([0-9a-f]{1,4}:){4}(((:[0-9a-f]{1,4}){1,3})|((:[0-9a-f]{1,4})?:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:))|(([0-9a-f]{1,4}:){3}(((:[0-9a-f]{1,4}){1,4})|((:[0-9a-f]{1,4}){0,2}:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:))|(([0-9a-f]{1,4}:){2}(((:[0-9a-f]{1,4}){1,5})|((:[0-9a-f]{1,4}){0,3}:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:))|(([0-9a-f]{1,4}:){1}(((:[0-9a-f]{1,4}){1,6})|((:[0-9a-f]{1,4}){0,4}:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:))|(:(((:[0-9a-f]{1,4}){1,7})|((:[0-9a-f]{1,4}){0,5}:((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}))|:)))$/i,
      regex,
      // uuid: http://tools.ietf.org/html/rfc4122
      uuid: /^(?:urn:uuid:)?[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i,
      // JSON-pointer: https://tools.ietf.org/html/rfc6901
      // uri fragment: https://tools.ietf.org/html/rfc3986#appendix-A
      "json-pointer": /^(?:\/(?:[^~/]|~0|~1)*)*$/,
      "json-pointer-uri-fragment": /^#(?:\/(?:[a-z0-9_\-.!$&'()*+,;:=@]|%[0-9a-f]{2}|~0|~1)*)*$/i,
      // relative JSON-pointer: http://tools.ietf.org/html/draft-luff-relative-json-pointer-00
      "relative-json-pointer": /^(?:0|[1-9][0-9]*)(?:#|(?:\/(?:[^~/]|~0|~1)*)*)$/,
      // the following formats are used by the openapi specification: https://spec.openapis.org/oas/v3.0.0#data-types
      // byte: https://github.com/miguelmota/is-base64
      byte,
      // signed 32 bit integer
      int32: { type: "number", validate: validateInt32 },
      // signed 64 bit integer
      int64: { type: "number", validate: validateInt64 },
      // C-type float
      float: { type: "number", validate: validateNumber },
      // C-type double
      double: { type: "number", validate: validateNumber },
      // hint to the UI to hide input strings
      password: true,
      // unchecked string payload
      binary: true,
    };
    exports.fastFormats = {
      ...exports.fullFormats,
      date: fmtDef(/^\d\d\d\d-[0-1]\d-[0-3]\d$/, compareDate),
      time: fmtDef(
        /^(?:[0-2]\d:[0-5]\d:[0-5]\d|23:59:60)(?:\.\d+)?(?:z|[+-]\d\d(?::?\d\d)?)$/i,
        compareTime,
      ),
      "date-time": fmtDef(
        /^\d\d\d\d-[0-1]\d-[0-3]\dt(?:[0-2]\d:[0-5]\d:[0-5]\d|23:59:60)(?:\.\d+)?(?:z|[+-]\d\d(?::?\d\d)?)$/i,
        compareDateTime,
      ),
      "iso-time": fmtDef(
        /^(?:[0-2]\d:[0-5]\d:[0-5]\d|23:59:60)(?:\.\d+)?(?:z|[+-]\d\d(?::?\d\d)?)?$/i,
        compareIsoTime,
      ),
      "iso-date-time": fmtDef(
        /^\d\d\d\d-[0-1]\d-[0-3]\d[t\s](?:[0-2]\d:[0-5]\d:[0-5]\d|23:59:60)(?:\.\d+)?(?:z|[+-]\d\d(?::?\d\d)?)?$/i,
        compareIsoDateTime,
      ),
      // uri: https://github.com/mafintosh/is-my-json-valid/blob/master/formats.js
      uri: /^(?:[a-z][a-z0-9+\-.]*:)(?:\/?\/)?[^\s]*$/i,
      "uri-reference": /^(?:(?:[a-z][a-z0-9+\-.]*:)?\/?\/)?(?:[^\\\s#][^\s#]*)?(?:#[^\\\s]*)?$/i,
      // email (sources from jsen validator):
      // http://stackoverflow.com/questions/201323/using-a-regular-expression-to-validate-an-email-address#answer-8829363
      // http://www.w3.org/TR/html5/forms.html#valid-e-mail-address (search for 'wilful violation')
      email:
        /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i,
    };
    exports.formatNames = Object.keys(exports.fullFormats);
    function isLeapYear(year) {
      return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    }
    var DATE = /^(\d\d\d\d)-(\d\d)-(\d\d)$/;
    var DAYS = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    function date(str) {
      const matches = DATE.exec(str);
      if (!matches) return false;
      const year = +matches[1];
      const month = +matches[2];
      const day = +matches[3];
      return (
        month >= 1 &&
        month <= 12 &&
        day >= 1 &&
        day <= (month === 2 && isLeapYear(year) ? 29 : DAYS[month])
      );
    }
    function compareDate(d1, d2) {
      if (!(d1 && d2)) return void 0;
      if (d1 > d2) return 1;
      if (d1 < d2) return -1;
      return 0;
    }
    var TIME = /^(\d\d):(\d\d):(\d\d(?:\.\d+)?)(z|([+-])(\d\d)(?::?(\d\d))?)?$/i;
    function getTime(strictTimeZone) {
      return function time(str) {
        const matches = TIME.exec(str);
        if (!matches) return false;
        const hr = +matches[1];
        const min = +matches[2];
        const sec = +matches[3];
        const tz = matches[4];
        const tzSign = matches[5] === "-" ? -1 : 1;
        const tzH = +(matches[6] || 0);
        const tzM = +(matches[7] || 0);
        if (tzH > 23 || tzM > 59 || (strictTimeZone && !tz)) return false;
        if (hr <= 23 && min <= 59 && sec < 60) return true;
        const utcMin = min - tzM * tzSign;
        const utcHr = hr - tzH * tzSign - (utcMin < 0 ? 1 : 0);
        return (utcHr === 23 || utcHr === -1) && (utcMin === 59 || utcMin === -1) && sec < 61;
      };
    }
    function compareTime(s1, s2) {
      if (!(s1 && s2)) return void 0;
      const t1 = /* @__PURE__ */ new Date("2020-01-01T" + s1).valueOf();
      const t2 = /* @__PURE__ */ new Date("2020-01-01T" + s2).valueOf();
      if (!(t1 && t2)) return void 0;
      return t1 - t2;
    }
    function compareIsoTime(t1, t2) {
      if (!(t1 && t2)) return void 0;
      const a1 = TIME.exec(t1);
      const a2 = TIME.exec(t2);
      if (!(a1 && a2)) return void 0;
      t1 = a1[1] + a1[2] + a1[3];
      t2 = a2[1] + a2[2] + a2[3];
      if (t1 > t2) return 1;
      if (t1 < t2) return -1;
      return 0;
    }
    var DATE_TIME_SEPARATOR = /t|\s/i;
    function getDateTime(strictTimeZone) {
      const time = getTime(strictTimeZone);
      return function date_time(str) {
        const dateTime = str.split(DATE_TIME_SEPARATOR);
        return dateTime.length === 2 && date(dateTime[0]) && time(dateTime[1]);
      };
    }
    function compareDateTime(dt1, dt2) {
      if (!(dt1 && dt2)) return void 0;
      const d1 = new Date(dt1).valueOf();
      const d2 = new Date(dt2).valueOf();
      if (!(d1 && d2)) return void 0;
      return d1 - d2;
    }
    function compareIsoDateTime(dt1, dt2) {
      if (!(dt1 && dt2)) return void 0;
      const [d1, t1] = dt1.split(DATE_TIME_SEPARATOR);
      const [d2, t2] = dt2.split(DATE_TIME_SEPARATOR);
      const res = compareDate(d1, d2);
      if (res === void 0) return void 0;
      return res || compareTime(t1, t2);
    }
    var NOT_URI_FRAGMENT = /\/|:/;
    var URI =
      /^(?:[a-z][a-z0-9+\-.]*:)(?:\/?\/(?:(?:[a-z0-9\-._~!$&'()*+,;=:]|%[0-9a-f]{2})*@)?(?:\[(?:(?:(?:(?:[0-9a-f]{1,4}:){6}|::(?:[0-9a-f]{1,4}:){5}|(?:[0-9a-f]{1,4})?::(?:[0-9a-f]{1,4}:){4}|(?:(?:[0-9a-f]{1,4}:){0,1}[0-9a-f]{1,4})?::(?:[0-9a-f]{1,4}:){3}|(?:(?:[0-9a-f]{1,4}:){0,2}[0-9a-f]{1,4})?::(?:[0-9a-f]{1,4}:){2}|(?:(?:[0-9a-f]{1,4}:){0,3}[0-9a-f]{1,4})?::[0-9a-f]{1,4}:|(?:(?:[0-9a-f]{1,4}:){0,4}[0-9a-f]{1,4})?::)(?:[0-9a-f]{1,4}:[0-9a-f]{1,4}|(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?))|(?:(?:[0-9a-f]{1,4}:){0,5}[0-9a-f]{1,4})?::[0-9a-f]{1,4}|(?:(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4})?::)|[Vv][0-9a-f]+\.[a-z0-9\-._~!$&'()*+,;=:]+)\]|(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)|(?:[a-z0-9\-._~!$&'()*+,;=]|%[0-9a-f]{2})*)(?::\d*)?(?:\/(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})*)*|\/(?:(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})+(?:\/(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})*)*)?|(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})+(?:\/(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})*)*)(?:\?(?:[a-z0-9\-._~!$&'()*+,;=:@/?]|%[0-9a-f]{2})*)?(?:#(?:[a-z0-9\-._~!$&'()*+,;=:@/?]|%[0-9a-f]{2})*)?$/i;
    function uri(str) {
      return NOT_URI_FRAGMENT.test(str) && URI.test(str);
    }
    var BYTE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/gm;
    function byte(str) {
      BYTE.lastIndex = 0;
      return BYTE.test(str);
    }
    var MIN_INT32 = -(2 ** 31);
    var MAX_INT32 = 2 ** 31 - 1;
    function validateInt32(value) {
      return Number.isInteger(value) && value <= MAX_INT32 && value >= MIN_INT32;
    }
    function validateInt64(value) {
      return Number.isInteger(value);
    }
    function validateNumber() {
      return true;
    }
    var Z_ANCHOR = /[^\\]\\Z/;
    function regex(str) {
      if (Z_ANCHOR.test(str)) return false;
      try {
        new RegExp(str);
        return true;
      } catch (e) {
        return false;
      }
    }
  },
});

// Ajv standalone output (validators)
var ApiError = validate20;
var func0 = Object.prototype.hasOwnProperty;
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
        if (data.code !== void 0 && func0.call(data, "code")) {
          const _errs1 = errors;
          if (typeof data.code !== "string") {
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
          var valid0 = _errs1 === errors;
        } else {
          var valid0 = true;
        }
        if (valid0) {
          if (data.message !== void 0 && func0.call(data, "message")) {
            const _errs3 = errors;
            if (typeof data.message !== "string") {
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
            var valid0 = _errs3 === errors;
          } else {
            var valid0 = true;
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
validate20.evaluated = {
  props: { code: true, message: true },
  dynamicProps: false,
  dynamicItems: false,
};
var ArchiveRequest = validate21;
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
      if ((data.reason === void 0 || !func0.call(data, "reason")) && (missing0 = "reason")) {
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
        if (data.notify !== void 0 && func0.call(data, "notify")) {
          const _errs1 = errors;
          if (typeof data.notify !== "boolean") {
            validate21.errors = [
              {
                instancePath: instancePath + "/notify",
                schemaPath: "#/properties/notify/type",
                keyword: "type",
                params: { type: "boolean" },
                message: "must be boolean",
              },
            ];
            return false;
          }
          var valid0 = _errs1 === errors;
        } else {
          var valid0 = true;
        }
        if (valid0) {
          if (data.reason !== void 0 && func0.call(data, "reason")) {
            const _errs3 = errors;
            if (typeof data.reason !== "string") {
              validate21.errors = [
                {
                  instancePath: instancePath + "/reason",
                  schemaPath: "#/properties/reason/type",
                  keyword: "type",
                  params: { type: "string" },
                  message: "must be string",
                },
              ];
              return false;
            }
            var valid0 = _errs3 === errors;
          } else {
            var valid0 = true;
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
validate21.evaluated = {
  props: { notify: true, reason: true },
  dynamicProps: false,
  dynamicItems: false,
};
var ArchiveResponse = validate22;
var func70 = require_ucs2length().default;
var formats0 = require_formats().fullFormats["date-time"];
var schema34 = {
  additionalProperties: false,
  properties: {
    deletedAt: { format: "date-time", maxLength: 64, type: ["string", "null"] },
    email: { format: "email", maxLength: 254, type: "string" },
    id: { type: "integer" },
    name: { type: "string" },
    nickname: { type: "string" },
    role: { $ref: "apixa-contract:/schemas/Role" },
  },
  required: ["id", "email", "name", "deletedAt", "role"],
  type: "object",
  $id: "apixa-contract:/schemas/User",
};
var schema35 = {
  enum: ["admin", "member", "guest"],
  type: "string",
  $id: "apixa-contract:/schemas/Role",
};
var formats4 =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;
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
      if (
        ((data.id === void 0 || !func0.call(data, "id")) && (missing0 = "id")) ||
        ((data.email === void 0 || !func0.call(data, "email")) && (missing0 = "email")) ||
        ((data.name === void 0 || !func0.call(data, "name")) && (missing0 = "name")) ||
        ((data.deletedAt === void 0 || !func0.call(data, "deletedAt")) &&
          (missing0 = "deletedAt")) ||
        ((data.role === void 0 || !func0.call(data, "role")) && (missing0 = "role"))
      ) {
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
          if (!(
            key0 === "deletedAt" ||
            key0 === "email" ||
            key0 === "id" ||
            key0 === "name" ||
            key0 === "nickname" ||
            key0 === "role"
          )) {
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
          if (data.deletedAt !== void 0 && func0.call(data, "deletedAt")) {
            let data0 = data.deletedAt;
            const _errs2 = errors;
            if (typeof data0 !== "string" && data0 !== null) {
              validate23.errors = [
                {
                  instancePath: instancePath + "/deletedAt",
                  schemaPath: "#/properties/deletedAt/type",
                  keyword: "type",
                  params: { type: schema34.properties.deletedAt.type },
                  message: "must be string,null",
                },
              ];
              return false;
            }
            if (errors === _errs2) {
              if (errors === _errs2) {
                if (typeof data0 === "string") {
                  if (func70(data0) > 64) {
                    validate23.errors = [
                      {
                        instancePath: instancePath + "/deletedAt",
                        schemaPath: "#/properties/deletedAt/maxLength",
                        keyword: "maxLength",
                        params: { limit: 64 },
                        message: "must NOT have more than 64 characters",
                      },
                    ];
                    return false;
                  } else {
                    if (!formats0.validate(data0)) {
                      validate23.errors = [
                        {
                          instancePath: instancePath + "/deletedAt",
                          schemaPath: "#/properties/deletedAt/format",
                          keyword: "format",
                          params: { format: "date-time" },
                          message: 'must match format "date-time"',
                        },
                      ];
                      return false;
                    }
                  }
                }
              }
            }
            var valid0 = _errs2 === errors;
          } else {
            var valid0 = true;
          }
          if (valid0) {
            if (data.email !== void 0 && func0.call(data, "email")) {
              let data1 = data.email;
              const _errs4 = errors;
              if (errors === _errs4) {
                if (errors === _errs4) {
                  if (typeof data1 === "string") {
                    if (func70(data1) > 254) {
                      validate23.errors = [
                        {
                          instancePath: instancePath + "/email",
                          schemaPath: "#/properties/email/maxLength",
                          keyword: "maxLength",
                          params: { limit: 254 },
                          message: "must NOT have more than 254 characters",
                        },
                      ];
                      return false;
                    } else {
                      if (!formats4.test(data1)) {
                        validate23.errors = [
                          {
                            instancePath: instancePath + "/email",
                            schemaPath: "#/properties/email/format",
                            keyword: "format",
                            params: { format: "email" },
                            message: 'must match format "email"',
                          },
                        ];
                        return false;
                      }
                    }
                  } else {
                    validate23.errors = [
                      {
                        instancePath: instancePath + "/email",
                        schemaPath: "#/properties/email/type",
                        keyword: "type",
                        params: { type: "string" },
                        message: "must be string",
                      },
                    ];
                    return false;
                  }
                }
              }
              var valid0 = _errs4 === errors;
            } else {
              var valid0 = true;
            }
            if (valid0) {
              if (data.id !== void 0 && func0.call(data, "id")) {
                let data2 = data.id;
                const _errs6 = errors;
                if (!(
                  typeof data2 == "number" &&
                  !(data2 % 1) &&
                  !isNaN(data2) &&
                  isFinite(data2)
                )) {
                  validate23.errors = [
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
                var valid0 = _errs6 === errors;
              } else {
                var valid0 = true;
              }
              if (valid0) {
                if (data.name !== void 0 && func0.call(data, "name")) {
                  const _errs8 = errors;
                  if (typeof data.name !== "string") {
                    validate23.errors = [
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
                  var valid0 = _errs8 === errors;
                } else {
                  var valid0 = true;
                }
                if (valid0) {
                  if (data.nickname !== void 0 && func0.call(data, "nickname")) {
                    const _errs10 = errors;
                    if (typeof data.nickname !== "string") {
                      validate23.errors = [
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
                    var valid0 = _errs10 === errors;
                  } else {
                    var valid0 = true;
                  }
                  if (valid0) {
                    if (data.role !== void 0 && func0.call(data, "role")) {
                      let data5 = data.role;
                      const _errs12 = errors;
                      if (typeof data5 !== "string") {
                        validate23.errors = [
                          {
                            instancePath: instancePath + "/role",
                            schemaPath: "apixa-contract:/schemas/Role/type",
                            keyword: "type",
                            params: { type: "string" },
                            message: "must be string",
                          },
                        ];
                        return false;
                      }
                      if (!(data5 === "admin" || data5 === "member" || data5 === "guest")) {
                        validate23.errors = [
                          {
                            instancePath: instancePath + "/role",
                            schemaPath: "apixa-contract:/schemas/Role/enum",
                            keyword: "enum",
                            params: { allowedValues: schema35.enum },
                            message: "must be equal to one of the allowed values",
                          },
                        ];
                        return false;
                      }
                      var valid0 = _errs12 === errors;
                    } else {
                      var valid0 = true;
                    }
                  }
                }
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
      if (
        ((data.archivedAt === void 0 || !func0.call(data, "archivedAt")) &&
          (missing0 = "archivedAt")) ||
        ((data.user === void 0 || !func0.call(data, "user")) && (missing0 = "user"))
      ) {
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
        if (data.archivedAt !== void 0 && func0.call(data, "archivedAt")) {
          let data0 = data.archivedAt;
          const _errs1 = errors;
          if (errors === _errs1) {
            if (errors === _errs1) {
              if (typeof data0 === "string") {
                if (func70(data0) > 64) {
                  validate22.errors = [
                    {
                      instancePath: instancePath + "/archivedAt",
                      schemaPath: "#/properties/archivedAt/maxLength",
                      keyword: "maxLength",
                      params: { limit: 64 },
                      message: "must NOT have more than 64 characters",
                    },
                  ];
                  return false;
                } else {
                  if (!formats0.validate(data0)) {
                    validate22.errors = [
                      {
                        instancePath: instancePath + "/archivedAt",
                        schemaPath: "#/properties/archivedAt/format",
                        keyword: "format",
                        params: { format: "date-time" },
                        message: 'must match format "date-time"',
                      },
                    ];
                    return false;
                  }
                }
              } else {
                validate22.errors = [
                  {
                    instancePath: instancePath + "/archivedAt",
                    schemaPath: "#/properties/archivedAt/type",
                    keyword: "type",
                    params: { type: "string" },
                    message: "must be string",
                  },
                ];
                return false;
              }
            }
          }
          var valid0 = _errs1 === errors;
        } else {
          var valid0 = true;
        }
        if (valid0) {
          if (data.user !== void 0 && func0.call(data, "user")) {
            const _errs3 = errors;
            if (
              !validate23(data.user, {
                instancePath: instancePath + "/user",
                parentData: data,
                parentDataProperty: "user",
                rootData,
                dynamicAnchors,
              })
            ) {
              vErrors = vErrors === null ? validate23.errors : vErrors.concat(validate23.errors);
              errors = vErrors.length;
            }
            var valid0 = _errs3 === errors;
          } else {
            var valid0 = true;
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
validate22.evaluated = {
  props: { archivedAt: true, user: true },
  dynamicProps: false,
  dynamicItems: false,
};
var Category = validate25;
var wrapper0 = { validate: validate25 };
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
        ((data.id === void 0 || !func0.call(data, "id")) && (missing0 = "id")) ||
        ((data.name === void 0 || !func0.call(data, "name")) && (missing0 = "name")) ||
        ((data.children === void 0 || !func0.call(data, "children")) && (missing0 = "children"))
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
        if (data.children !== void 0 && func0.call(data, "children")) {
          let data0 = data.children;
          const _errs1 = errors;
          if (errors === _errs1) {
            if (Array.isArray(data0)) {
              var valid1 = true;
              const len0 = data0.length;
              for (let i0 = 0; i0 < len0; i0++) {
                const _errs3 = errors;
                if (
                  !wrapper0.validate(data0[i0], {
                    instancePath: instancePath + "/children/" + i0,
                    parentData: data0,
                    parentDataProperty: i0,
                    rootData,
                    dynamicAnchors,
                  })
                ) {
                  vErrors =
                    vErrors === null
                      ? wrapper0.validate.errors
                      : vErrors.concat(wrapper0.validate.errors);
                  errors = vErrors.length;
                }
                var valid1 = _errs3 === errors;
                if (!valid1) {
                  break;
                }
              }
            } else {
              validate25.errors = [
                {
                  instancePath: instancePath + "/children",
                  schemaPath: "#/properties/children/type",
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
          if (data.id !== void 0 && func0.call(data, "id")) {
            let data2 = data.id;
            const _errs4 = errors;
            if (!(typeof data2 == "number" && !(data2 % 1) && !isNaN(data2) && isFinite(data2))) {
              validate25.errors = [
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
            var valid0 = _errs4 === errors;
          } else {
            var valid0 = true;
          }
          if (valid0) {
            if (data.name !== void 0 && func0.call(data, "name")) {
              const _errs6 = errors;
              if (typeof data.name !== "string") {
                validate25.errors = [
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
              var valid0 = _errs6 === errors;
            } else {
              var valid0 = true;
            }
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
  props: { children: true, id: true, name: true },
  dynamicProps: false,
  dynamicItems: false,
};
var CreateUser = validate26;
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
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if (
        ((data.email === void 0 || !func0.call(data, "email")) && (missing0 = "email")) ||
        ((data.name === void 0 || !func0.call(data, "name")) && (missing0 = "name")) ||
        ((data.role === void 0 || !func0.call(data, "role")) && (missing0 = "role"))
      ) {
        validate26.errors = [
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
          if (!(key0 === "email" || key0 === "name" || key0 === "nickname" || key0 === "role")) {
            validate26.errors = [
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
          if (data.email !== void 0 && func0.call(data, "email")) {
            let data0 = data.email;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (errors === _errs2) {
                if (typeof data0 === "string") {
                  if (func70(data0) > 254) {
                    validate26.errors = [
                      {
                        instancePath: instancePath + "/email",
                        schemaPath: "#/properties/email/maxLength",
                        keyword: "maxLength",
                        params: { limit: 254 },
                        message: "must NOT have more than 254 characters",
                      },
                    ];
                    return false;
                  } else {
                    if (!formats4.test(data0)) {
                      validate26.errors = [
                        {
                          instancePath: instancePath + "/email",
                          schemaPath: "#/properties/email/format",
                          keyword: "format",
                          params: { format: "email" },
                          message: 'must match format "email"',
                        },
                      ];
                      return false;
                    }
                  }
                } else {
                  validate26.errors = [
                    {
                      instancePath: instancePath + "/email",
                      schemaPath: "#/properties/email/type",
                      keyword: "type",
                      params: { type: "string" },
                      message: "must be string",
                    },
                  ];
                  return false;
                }
              }
            }
            var valid0 = _errs2 === errors;
          } else {
            var valid0 = true;
          }
          if (valid0) {
            if (data.name !== void 0 && func0.call(data, "name")) {
              const _errs4 = errors;
              if (typeof data.name !== "string") {
                validate26.errors = [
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
              var valid0 = _errs4 === errors;
            } else {
              var valid0 = true;
            }
            if (valid0) {
              if (data.nickname !== void 0 && func0.call(data, "nickname")) {
                const _errs6 = errors;
                if (typeof data.nickname !== "string") {
                  validate26.errors = [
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
                var valid0 = _errs6 === errors;
              } else {
                var valid0 = true;
              }
              if (valid0) {
                if (data.role !== void 0 && func0.call(data, "role")) {
                  let data3 = data.role;
                  const _errs8 = errors;
                  if (typeof data3 !== "string") {
                    validate26.errors = [
                      {
                        instancePath: instancePath + "/role",
                        schemaPath: "apixa-contract:/schemas/Role/type",
                        keyword: "type",
                        params: { type: "string" },
                        message: "must be string",
                      },
                    ];
                    return false;
                  }
                  if (!(data3 === "admin" || data3 === "member" || data3 === "guest")) {
                    validate26.errors = [
                      {
                        instancePath: instancePath + "/role",
                        schemaPath: "apixa-contract:/schemas/Role/enum",
                        keyword: "enum",
                        params: { allowedValues: schema35.enum },
                        message: "must be equal to one of the allowed values",
                      },
                    ];
                    return false;
                  }
                  var valid0 = _errs8 === errors;
                } else {
                  var valid0 = true;
                }
              }
            }
          }
        }
      }
    } else {
      validate26.errors = [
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
  validate26.errors = vErrors;
  return errors === 0;
}
validate26.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var Product = validate27;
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
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing0;
      if (
        ((data.id === void 0 || !func0.call(data, "id")) && (missing0 = "id")) ||
        ((data.name === void 0 || !func0.call(data, "name")) && (missing0 = "name")) ||
        ((data.price === void 0 || !func0.call(data, "price")) && (missing0 = "price"))
      ) {
        validate27.errors = [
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
          if (!(key0 === "dims" || key0 === "id" || key0 === "name" || key0 === "price")) {
            validate27.errors = [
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
          if (data.dims !== void 0 && func0.call(data, "dims")) {
            let data0 = data.dims;
            const _errs2 = errors;
            if (errors === _errs2) {
              if (Array.isArray(data0)) {
                if (data0.length > 2) {
                  validate27.errors = [
                    {
                      instancePath: instancePath + "/dims",
                      schemaPath: "#/properties/dims/maxItems",
                      keyword: "maxItems",
                      params: { limit: 2 },
                      message: "must NOT have more than 2 items",
                    },
                  ];
                  return false;
                } else {
                  if (data0.length < 2) {
                    validate27.errors = [
                      {
                        instancePath: instancePath + "/dims",
                        schemaPath: "#/properties/dims/minItems",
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
                      if (!(typeof data1 == "number" && isFinite(data1))) {
                        validate27.errors = [
                          {
                            instancePath: instancePath + "/dims/0",
                            schemaPath: "#/properties/dims/prefixItems/0/type",
                            keyword: "type",
                            params: { type: "number" },
                            message: "must be number",
                          },
                        ];
                        return false;
                      }
                      var valid1 = _errs4 === errors;
                    }
                    if (valid1) {
                      if (len0 > 1) {
                        let data2 = data0[1];
                        const _errs6 = errors;
                        if (!(typeof data2 == "number" && isFinite(data2))) {
                          validate27.errors = [
                            {
                              instancePath: instancePath + "/dims/1",
                              schemaPath: "#/properties/dims/prefixItems/1/type",
                              keyword: "type",
                              params: { type: "number" },
                              message: "must be number",
                            },
                          ];
                          return false;
                        }
                        var valid1 = _errs6 === errors;
                      }
                      if (valid1) {
                        const len1 = data0.length;
                        if (!(len1 <= 2)) {
                          validate27.errors = [
                            {
                              instancePath: instancePath + "/dims",
                              schemaPath: "#/properties/dims/items",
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
                }
              } else {
                validate27.errors = [
                  {
                    instancePath: instancePath + "/dims",
                    schemaPath: "#/properties/dims/type",
                    keyword: "type",
                    params: { type: "array" },
                    message: "must be array",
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
            if (data.id !== void 0 && func0.call(data, "id")) {
              let data3 = data.id;
              const _errs8 = errors;
              if (!(typeof data3 == "number" && !(data3 % 1) && !isNaN(data3) && isFinite(data3))) {
                validate27.errors = [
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
              var valid0 = _errs8 === errors;
            } else {
              var valid0 = true;
            }
            if (valid0) {
              if (data.name !== void 0 && func0.call(data, "name")) {
                const _errs10 = errors;
                if (typeof data.name !== "string") {
                  validate27.errors = [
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
                var valid0 = _errs10 === errors;
              } else {
                var valid0 = true;
              }
              if (valid0) {
                if (data.price !== void 0 && func0.call(data, "price")) {
                  let data5 = data.price;
                  const _errs12 = errors;
                  if (!(typeof data5 == "number" && isFinite(data5))) {
                    validate27.errors = [
                      {
                        instancePath: instancePath + "/price",
                        schemaPath: "#/properties/price/type",
                        keyword: "type",
                        params: { type: "number" },
                        message: "must be number",
                      },
                    ];
                    return false;
                  }
                  var valid0 = _errs12 === errors;
                } else {
                  var valid0 = true;
                }
              }
            }
          }
        }
      }
    } else {
      validate27.errors = [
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
  validate27.errors = vErrors;
  return errors === 0;
}
validate27.evaluated = { props: true, dynamicProps: false, dynamicItems: false };
var Role = validate28;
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
  if (typeof data !== "string") {
    validate28.errors = [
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
  if (!(data === "admin" || data === "member" || data === "guest")) {
    validate28.errors = [
      {
        instancePath,
        schemaPath: "#/enum",
        keyword: "enum",
        params: { allowedValues: schema35.enum },
        message: "must be equal to one of the allowed values",
      },
    ];
    return false;
  }
  validate28.errors = vErrors;
  return errors === 0;
}
validate28.evaluated = { dynamicProps: false, dynamicItems: false };
var UpdateUser = validate29;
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
      const _errs1 = errors;
      for (const key0 of Object.keys(data)) {
        if (!(key0 === "email" || key0 === "name" || key0 === "nickname" || key0 === "role")) {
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
        if (data.email !== void 0 && func0.call(data, "email")) {
          let data0 = data.email;
          const _errs2 = errors;
          if (errors === _errs2) {
            if (errors === _errs2) {
              if (typeof data0 === "string") {
                if (func70(data0) > 254) {
                  validate29.errors = [
                    {
                      instancePath: instancePath + "/email",
                      schemaPath: "#/properties/email/maxLength",
                      keyword: "maxLength",
                      params: { limit: 254 },
                      message: "must NOT have more than 254 characters",
                    },
                  ];
                  return false;
                } else {
                  if (!formats4.test(data0)) {
                    validate29.errors = [
                      {
                        instancePath: instancePath + "/email",
                        schemaPath: "#/properties/email/format",
                        keyword: "format",
                        params: { format: "email" },
                        message: 'must match format "email"',
                      },
                    ];
                    return false;
                  }
                }
              } else {
                validate29.errors = [
                  {
                    instancePath: instancePath + "/email",
                    schemaPath: "#/properties/email/type",
                    keyword: "type",
                    params: { type: "string" },
                    message: "must be string",
                  },
                ];
                return false;
              }
            }
          }
          var valid0 = _errs2 === errors;
        } else {
          var valid0 = true;
        }
        if (valid0) {
          if (data.name !== void 0 && func0.call(data, "name")) {
            const _errs4 = errors;
            if (typeof data.name !== "string") {
              validate29.errors = [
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
            var valid0 = _errs4 === errors;
          } else {
            var valid0 = true;
          }
          if (valid0) {
            if (data.nickname !== void 0 && func0.call(data, "nickname")) {
              const _errs6 = errors;
              if (typeof data.nickname !== "string") {
                validate29.errors = [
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
              var valid0 = _errs6 === errors;
            } else {
              var valid0 = true;
            }
            if (valid0) {
              if (data.role !== void 0 && func0.call(data, "role")) {
                let data3 = data.role;
                const _errs8 = errors;
                if (typeof data3 !== "string") {
                  validate29.errors = [
                    {
                      instancePath: instancePath + "/role",
                      schemaPath: "apixa-contract:/schemas/Role/type",
                      keyword: "type",
                      params: { type: "string" },
                      message: "must be string",
                    },
                  ];
                  return false;
                }
                if (!(data3 === "admin" || data3 === "member" || data3 === "guest")) {
                  validate29.errors = [
                    {
                      instancePath: instancePath + "/role",
                      schemaPath: "apixa-contract:/schemas/Role/enum",
                      keyword: "enum",
                      params: { allowedValues: schema35.enum },
                      message: "must be equal to one of the allowed values",
                    },
                  ];
                  return false;
                }
                var valid0 = _errs8 === errors;
              } else {
                var valid0 = true;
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
var User = validate23;
var ValidationProblem = validate30;
var schema43 = {
  properties: {
    code: { type: "string" },
    issues: {
      items: {
        properties: {
          message: { type: "string" },
          path: { items: { type: ["string", "integer"] }, type: "array" },
        },
        required: ["path", "message"],
        type: "object",
      },
      type: "array",
    },
    message: { type: "string" },
  },
  required: ["code", "message", "issues"],
  type: "object",
  $id: "apixa-contract:/schemas/ValidationProblem",
};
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
      if (
        ((data.code === void 0 || !func0.call(data, "code")) && (missing0 = "code")) ||
        ((data.message === void 0 || !func0.call(data, "message")) && (missing0 = "message")) ||
        ((data.issues === void 0 || !func0.call(data, "issues")) && (missing0 = "issues"))
      ) {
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
        if (data.code !== void 0 && func0.call(data, "code")) {
          const _errs1 = errors;
          if (typeof data.code !== "string") {
            validate30.errors = [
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
          var valid0 = _errs1 === errors;
        } else {
          var valid0 = true;
        }
        if (valid0) {
          if (data.issues !== void 0 && func0.call(data, "issues")) {
            let data1 = data.issues;
            const _errs3 = errors;
            if (errors === _errs3) {
              if (Array.isArray(data1)) {
                var valid1 = true;
                const len0 = data1.length;
                for (let i0 = 0; i0 < len0; i0++) {
                  let data2 = data1[i0];
                  const _errs5 = errors;
                  if (errors === _errs5) {
                    if (data2 && typeof data2 == "object" && !Array.isArray(data2)) {
                      let missing1;
                      if (
                        ((data2.path === void 0 || !func0.call(data2, "path")) &&
                          (missing1 = "path")) ||
                        ((data2.message === void 0 || !func0.call(data2, "message")) &&
                          (missing1 = "message"))
                      ) {
                        validate30.errors = [
                          {
                            instancePath: instancePath + "/issues/" + i0,
                            schemaPath: "#/properties/issues/items/required",
                            keyword: "required",
                            params: { missingProperty: missing1 },
                            message: "must have required property '" + missing1 + "'",
                          },
                        ];
                        return false;
                      } else {
                        if (data2.message !== void 0 && func0.call(data2, "message")) {
                          const _errs7 = errors;
                          if (typeof data2.message !== "string") {
                            validate30.errors = [
                              {
                                instancePath: instancePath + "/issues/" + i0 + "/message",
                                schemaPath: "#/properties/issues/items/properties/message/type",
                                keyword: "type",
                                params: { type: "string" },
                                message: "must be string",
                              },
                            ];
                            return false;
                          }
                          var valid2 = _errs7 === errors;
                        } else {
                          var valid2 = true;
                        }
                        if (valid2) {
                          if (data2.path !== void 0 && func0.call(data2, "path")) {
                            let data4 = data2.path;
                            const _errs9 = errors;
                            if (errors === _errs9) {
                              if (Array.isArray(data4)) {
                                var valid3 = true;
                                const len1 = data4.length;
                                for (let i1 = 0; i1 < len1; i1++) {
                                  let data5 = data4[i1];
                                  const _errs11 = errors;
                                  if (
                                    typeof data5 !== "string" &&
                                    !(
                                      typeof data5 == "number" &&
                                      !(data5 % 1) &&
                                      !isNaN(data5) &&
                                      isFinite(data5)
                                    )
                                  ) {
                                    validate30.errors = [
                                      {
                                        instancePath:
                                          instancePath + "/issues/" + i0 + "/path/" + i1,
                                        schemaPath:
                                          "#/properties/issues/items/properties/path/items/type",
                                        keyword: "type",
                                        params: {
                                          type: schema43.properties.issues.items.properties.path
                                            .items.type,
                                        },
                                        message: "must be string,integer",
                                      },
                                    ];
                                    return false;
                                  }
                                  var valid3 = _errs11 === errors;
                                  if (!valid3) {
                                    break;
                                  }
                                }
                              } else {
                                validate30.errors = [
                                  {
                                    instancePath: instancePath + "/issues/" + i0 + "/path",
                                    schemaPath: "#/properties/issues/items/properties/path/type",
                                    keyword: "type",
                                    params: { type: "array" },
                                    message: "must be array",
                                  },
                                ];
                                return false;
                              }
                            }
                            var valid2 = _errs9 === errors;
                          } else {
                            var valid2 = true;
                          }
                        }
                      }
                    } else {
                      validate30.errors = [
                        {
                          instancePath: instancePath + "/issues/" + i0,
                          schemaPath: "#/properties/issues/items/type",
                          keyword: "type",
                          params: { type: "object" },
                          message: "must be object",
                        },
                      ];
                      return false;
                    }
                  }
                  var valid1 = _errs5 === errors;
                  if (!valid1) {
                    break;
                  }
                }
              } else {
                validate30.errors = [
                  {
                    instancePath: instancePath + "/issues",
                    schemaPath: "#/properties/issues/type",
                    keyword: "type",
                    params: { type: "array" },
                    message: "must be array",
                  },
                ];
                return false;
              }
            }
            var valid0 = _errs3 === errors;
          } else {
            var valid0 = true;
          }
          if (valid0) {
            if (data.message !== void 0 && func0.call(data, "message")) {
              const _errs13 = errors;
              if (typeof data.message !== "string") {
                validate30.errors = [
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
              var valid0 = _errs13 === errors;
            } else {
              var valid0 = true;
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
validate30.evaluated = {
  props: { code: true, issues: true, message: true },
  dynamicProps: false,
  dynamicItems: false,
};
var listUsers_query = validate31;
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
            if (data0 > 100 || isNaN(data0)) {
              validate31.errors = [
                {
                  instancePath: instancePath + "/limit",
                  schemaPath: "#/properties/limit/maximum",
                  keyword: "maximum",
                  params: { comparison: "<=", limit: 100 },
                  message: "must be <= 100",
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
        var valid0 = _errs1 === errors;
      } else {
        var valid0 = true;
      }
      if (valid0) {
        if (data.search !== void 0 && func0.call(data, "search")) {
          let data1 = data.search;
          const _errs3 = errors;
          if (errors === _errs3) {
            if (typeof data1 === "string") {
              if (func70(data1) < 1) {
                validate31.errors = [
                  {
                    instancePath: instancePath + "/search",
                    schemaPath: "#/properties/search/minLength",
                    keyword: "minLength",
                    params: { limit: 1 },
                    message: "must NOT have fewer than 1 characters",
                  },
                ];
                return false;
              }
            } else {
              validate31.errors = [
                {
                  instancePath: instancePath + "/search",
                  schemaPath: "#/properties/search/type",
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
validate31.evaluated = {
  props: { limit: true, search: true },
  dynamicProps: false,
  dynamicItems: false,
};
var users_error = validate32;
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
        if (data.code !== void 0 && func0.call(data, "code")) {
          const _errs4 = errors;
          if (typeof data.code !== "string") {
            const err1 = {
              instancePath: instancePath + "/code",
              schemaPath: "apixa-contract:/schemas/ApiError/properties/code/type",
              keyword: "type",
              params: { type: "string" },
              message: "must be string",
            };
            if (vErrors === null) {
              vErrors = [err1];
            } else {
              vErrors.push(err1);
            }
            errors++;
          }
          var valid2 = _errs4 === errors;
        } else {
          var valid2 = true;
        }
        if (valid2) {
          if (data.message !== void 0 && func0.call(data, "message")) {
            const _errs6 = errors;
            if (typeof data.message !== "string") {
              const err2 = {
                instancePath: instancePath + "/message",
                schemaPath: "apixa-contract:/schemas/ApiError/properties/message/type",
                keyword: "type",
                params: { type: "string" },
                message: "must be string",
              };
              if (vErrors === null) {
                vErrors = [err2];
              } else {
                vErrors.push(err2);
              }
              errors++;
            }
            var valid2 = _errs6 === errors;
          } else {
            var valid2 = true;
          }
        }
      }
    } else {
      const err3 = {
        instancePath,
        schemaPath: "apixa-contract:/schemas/ApiError/type",
        keyword: "type",
        params: { type: "object" },
        message: "must be object",
      };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
  }
  var _valid0 = _errs1 === errors;
  valid0 = valid0 || _valid0;
  if (_valid0) {
    var props0 = {};
    props0.code = true;
    props0.message = true;
  }
  const _errs8 = errors;
  const _errs9 = errors;
  if (errors === _errs9) {
    if (data && typeof data == "object" && !Array.isArray(data)) {
      let missing1;
      if (
        ((data.code === void 0 || !func0.call(data, "code")) && (missing1 = "code")) ||
        ((data.message === void 0 || !func0.call(data, "message")) && (missing1 = "message")) ||
        ((data.issues === void 0 || !func0.call(data, "issues")) && (missing1 = "issues"))
      ) {
        const err4 = {
          instancePath,
          schemaPath: "apixa-contract:/schemas/ValidationProblem/required",
          keyword: "required",
          params: { missingProperty: missing1 },
          message: "must have required property '" + missing1 + "'",
        };
        if (vErrors === null) {
          vErrors = [err4];
        } else {
          vErrors.push(err4);
        }
        errors++;
      } else {
        if (data.code !== void 0 && func0.call(data, "code")) {
          const _errs11 = errors;
          if (typeof data.code !== "string") {
            const err5 = {
              instancePath: instancePath + "/code",
              schemaPath: "apixa-contract:/schemas/ValidationProblem/properties/code/type",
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
          var valid4 = _errs11 === errors;
        } else {
          var valid4 = true;
        }
        if (valid4) {
          if (data.issues !== void 0 && func0.call(data, "issues")) {
            let data3 = data.issues;
            const _errs13 = errors;
            if (errors === _errs13) {
              if (Array.isArray(data3)) {
                var valid5 = true;
                const len0 = data3.length;
                for (let i0 = 0; i0 < len0; i0++) {
                  let data4 = data3[i0];
                  const _errs15 = errors;
                  if (errors === _errs15) {
                    if (data4 && typeof data4 == "object" && !Array.isArray(data4)) {
                      let missing2;
                      if (
                        ((data4.path === void 0 || !func0.call(data4, "path")) &&
                          (missing2 = "path")) ||
                        ((data4.message === void 0 || !func0.call(data4, "message")) &&
                          (missing2 = "message"))
                      ) {
                        const err6 = {
                          instancePath: instancePath + "/issues/" + i0,
                          schemaPath:
                            "apixa-contract:/schemas/ValidationProblem/properties/issues/items/required",
                          keyword: "required",
                          params: { missingProperty: missing2 },
                          message: "must have required property '" + missing2 + "'",
                        };
                        if (vErrors === null) {
                          vErrors = [err6];
                        } else {
                          vErrors.push(err6);
                        }
                        errors++;
                      } else {
                        if (data4.message !== void 0 && func0.call(data4, "message")) {
                          const _errs17 = errors;
                          if (typeof data4.message !== "string") {
                            const err7 = {
                              instancePath: instancePath + "/issues/" + i0 + "/message",
                              schemaPath:
                                "apixa-contract:/schemas/ValidationProblem/properties/issues/items/properties/message/type",
                              keyword: "type",
                              params: { type: "string" },
                              message: "must be string",
                            };
                            if (vErrors === null) {
                              vErrors = [err7];
                            } else {
                              vErrors.push(err7);
                            }
                            errors++;
                          }
                          var valid6 = _errs17 === errors;
                        } else {
                          var valid6 = true;
                        }
                        if (valid6) {
                          if (data4.path !== void 0 && func0.call(data4, "path")) {
                            let data6 = data4.path;
                            const _errs19 = errors;
                            if (errors === _errs19) {
                              if (Array.isArray(data6)) {
                                var valid7 = true;
                                const len1 = data6.length;
                                for (let i1 = 0; i1 < len1; i1++) {
                                  let data7 = data6[i1];
                                  const _errs21 = errors;
                                  if (
                                    typeof data7 !== "string" &&
                                    !(
                                      typeof data7 == "number" &&
                                      !(data7 % 1) &&
                                      !isNaN(data7) &&
                                      isFinite(data7)
                                    )
                                  ) {
                                    const err8 = {
                                      instancePath: instancePath + "/issues/" + i0 + "/path/" + i1,
                                      schemaPath:
                                        "apixa-contract:/schemas/ValidationProblem/properties/issues/items/properties/path/items/type",
                                      keyword: "type",
                                      params: {
                                        type: schema43.properties.issues.items.properties.path.items
                                          .type,
                                      },
                                      message: "must be string,integer",
                                    };
                                    if (vErrors === null) {
                                      vErrors = [err8];
                                    } else {
                                      vErrors.push(err8);
                                    }
                                    errors++;
                                  }
                                  var valid7 = _errs21 === errors;
                                  if (!valid7) {
                                    break;
                                  }
                                }
                              } else {
                                const err9 = {
                                  instancePath: instancePath + "/issues/" + i0 + "/path",
                                  schemaPath:
                                    "apixa-contract:/schemas/ValidationProblem/properties/issues/items/properties/path/type",
                                  keyword: "type",
                                  params: { type: "array" },
                                  message: "must be array",
                                };
                                if (vErrors === null) {
                                  vErrors = [err9];
                                } else {
                                  vErrors.push(err9);
                                }
                                errors++;
                              }
                            }
                            var valid6 = _errs19 === errors;
                          } else {
                            var valid6 = true;
                          }
                        }
                      }
                    } else {
                      const err10 = {
                        instancePath: instancePath + "/issues/" + i0,
                        schemaPath:
                          "apixa-contract:/schemas/ValidationProblem/properties/issues/items/type",
                        keyword: "type",
                        params: { type: "object" },
                        message: "must be object",
                      };
                      if (vErrors === null) {
                        vErrors = [err10];
                      } else {
                        vErrors.push(err10);
                      }
                      errors++;
                    }
                  }
                  var valid5 = _errs15 === errors;
                  if (!valid5) {
                    break;
                  }
                }
              } else {
                const err11 = {
                  instancePath: instancePath + "/issues",
                  schemaPath: "apixa-contract:/schemas/ValidationProblem/properties/issues/type",
                  keyword: "type",
                  params: { type: "array" },
                  message: "must be array",
                };
                if (vErrors === null) {
                  vErrors = [err11];
                } else {
                  vErrors.push(err11);
                }
                errors++;
              }
            }
            var valid4 = _errs13 === errors;
          } else {
            var valid4 = true;
          }
          if (valid4) {
            if (data.message !== void 0 && func0.call(data, "message")) {
              const _errs23 = errors;
              if (typeof data.message !== "string") {
                const err12 = {
                  instancePath: instancePath + "/message",
                  schemaPath: "apixa-contract:/schemas/ValidationProblem/properties/message/type",
                  keyword: "type",
                  params: { type: "string" },
                  message: "must be string",
                };
                if (vErrors === null) {
                  vErrors = [err12];
                } else {
                  vErrors.push(err12);
                }
                errors++;
              }
              var valid4 = _errs23 === errors;
            } else {
              var valid4 = true;
            }
          }
        }
      }
    } else {
      const err13 = {
        instancePath,
        schemaPath: "apixa-contract:/schemas/ValidationProblem/type",
        keyword: "type",
        params: { type: "object" },
        message: "must be object",
      };
      if (vErrors === null) {
        vErrors = [err13];
      } else {
        vErrors.push(err13);
      }
      errors++;
    }
  }
  var _valid0 = _errs8 === errors;
  valid0 = valid0 || _valid0;
  if (_valid0) {
    if (props0 !== true) {
      props0 = props0 || {};
      props0.code = true;
      props0.issues = true;
      props0.message = true;
    }
  }
  if (!valid0) {
    const err14 = {
      instancePath,
      schemaPath: "#/anyOf",
      keyword: "anyOf",
      params: {},
      message: "must match a schema in anyOf",
    };
    if (vErrors === null) {
      vErrors = [err14];
    } else {
      vErrors.push(err14);
    }
    errors++;
    validate32.errors = vErrors;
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
  validate32.errors = vErrors;
  evaluated0.props = props0;
  return errors === 0;
}
validate32.evaluated = { dynamicProps: true, dynamicItems: false };
export {
  ApiError,
  ArchiveRequest,
  ArchiveResponse,
  Category,
  CreateUser,
  Product,
  Role,
  UpdateUser,
  User,
  ValidationProblem,
  listUsers_query,
  users_error,
};
