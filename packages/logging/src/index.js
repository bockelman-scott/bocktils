/**
 * @fileOverview
 *
 * @module LoggingUtils
 *
 * @author Scott Bockelman
 * @license MIT
 */

const core = require( "@toolbocks/core" );

const jsonUtils = require( "@toolbocks/json" );

const { moduleUtils, constants, typeUtils, stringUtils, arrayUtils } = core;

const { _ud = "undefined", konsole = console, $scope } = constants;

// noinspection FunctionTooLongJS
(function exposeModule()
{
    const INTERNAL_NAME = "__BOCK__LOGGING_UTILITIES__";

    if ( $scope() && (null != $scope()[INTERNAL_NAME]) )
    {
        return $scope()[INTERNAL_NAME];
    }

    const
        {
            ModuleEvent,
            ToolBocksModule,
            IterationCap,
            ExecutionMode,
            StatefulListener,
            StackTrace,
            ILogger,
            ConditionalLogger,
            objectToString,
            readProperty,
            resolveError,
            lock,
            populateOptions,
            attempt,
            attemptSilent,
            asyncAttempt,
            $ln
        } = moduleUtils;

    const
        {
            _mt_str,
            _mt = _mt_str,
            _spc,
            _comma,
            _colon,
            _num,
            _str,
            _obj,
            _fun,
            _lf,
            _crlf,
            funcName,
            _defaultLocaleString = "en-US",
            S_ERROR = "error",
            no_op,
            ignore
        } = constants;

    /**
     * This is a dictionary of this module's dependencies.
     * <br>
     * It is exported as a property of this module,
     * allowing us to just import this module<br>
     * and then import or use the other utilities<br>
     * as properties of this module.
     * <br>
     * @dict
     * @type {Object}
     * @alias module:LoggingUtils#dependencies
     */
    const dependencies =
        {
            moduleUtils, constants, typeUtils, stringUtils, arrayUtils
        };

    if ( _ud === typeof CustomEvent )
    {
        CustomEvent = ModuleEvent;
    }

    const
        {
            isNull,
            isString,
            isNumeric,
            isNumber,
            isObject,
            isNonNullObject,
            isArray,
            isFunction,
            isAsyncFunction,
            isClass,
            isDate,
            isError,
            firstError,
            isEvent,
            firstMatchingType,
            getClass,
            getClassName,
            delegateTo,
            toObjectLiteral,
            clamp = moduleUtils.clamp
        } = typeUtils;

    const
        {
            asString,
            asInt,
            isBlank,
            lcase,
            ucase,
            trimLeadingCharacters,
            isJsonObject,
            isJsonArray
        } = stringUtils;

    const { asArray, varargs, Filters, concatenateConsecutiveStrings, unique, AsyncBoundedStack } = arrayUtils;

    const { asObject, parseJson } = jsonUtils;

    const toolBocksModule = new ToolBocksModule( "LoggingUtils", INTERNAL_NAME );

    const LOG = "log";
    const INFO = "info";
    const WARN = "warn";
    const ERROR = "error";
    const DEBUG = "debug";
    const TRACE = "trace";

    const LOGGER_METHODS =
        {
            LOG, INFO, WARN, ERROR, DEBUG, TRACE
        };

    class LogLevel
    {
        #id;
        #name;

        constructor( pId, pName )
        {
            this.#id = isNumeric( pId ) ? asInt( pId ) : 0;
            this.#name = lcase( asString( pName, true ) );

            LogLevel.CACHE[this.#id] = this;
            LogLevel.CACHE[this.#name] = this;
        }

        get id() { return this.#id; }

        get name() { return this.#name; }

        toString() { return this.#name; }

        [Symbol.toPrimitive]()
        {
            return this.#name;
        }

        [Symbol.toStringTag]()
        {
            return `[object LogLevel::${this.id}, ${this.name}]`;
        }

        equals( pLevel )
        {
            if ( pLevel instanceof this.constructor )
            {
                return this.#id === pLevel.id || this.#name === pLevel.name;
            }

            if ( isNumeric( pLevel ) )
            {
                return this.#id === asInt( pLevel );
            }

            if ( isString( pLevel ) )
            {
                return this.#name === lcase( asString( pLevel, true ) );
            }
        }

        isLessThan( pLevel )
        {
            return this.compareTo( pLevel ) < 0;
        }

        isGreaterThan( pLevel )
        {
            return this.compareTo( pLevel ) > 0;
        }

        compareTo( pLevel )
        {
            const other = (pLevel instanceof this.constructor) ? pLevel : (LogLevel.getLevel( pLevel ) || isNumeric( pLevel ) ? asInt( pLevel ) : pLevel);

            if ( other instanceof this.constructor )
            {
                return this.#id < other.id ? -1 : (this.#id > other.id ? 1 : 0);
            }
            else if ( isNumber( other ) )
            {
                return this.#id < other ? -1 : (this.#id > other ? 1 : 0);
            }

            return 1;
        }

        isEnabled( pLevel )
        {
            return this.compareTo( pLevel ) >= 0;
        }
    }

    LogLevel.CACHE = {};

    LogLevel.getLevel = function( pIdOrName )
    {
        return (pIdOrName instanceof LogLevel) ? pIdOrName : (LogLevel.CACHE[pIdOrName] ?? LogLevel.CACHE[lcase( asString( pIdOrName, true ) )]);
    };

    LogLevel.resolveLevel = function( pLevel )
    {
        return (pLevel instanceof LogLevel ? pLevel : LogLevel.getLevel( pLevel )) || LogLevel.DEFAULT;
    };

    LogLevel.ALL = lock( new LogLevel( Number.MIN_SAFE_INTEGER, "ALL" ) );
    LogLevel.ERROR = lock( new LogLevel( 200, ucase( ERROR ) ) );
    LogLevel.WARN = lock( new LogLevel( 300, ucase( WARN ) ) );
    LogLevel.INFO = lock( new LogLevel( 400, ucase( INFO ) ) );
    LogLevel.DEBUG = lock( new LogLevel( 500, ucase( DEBUG ) ) );
    LogLevel.TRACE = lock( new LogLevel( 600, ucase( TRACE ) ) );
    LogLevel.OFF = lock( new LogLevel( Number.MAX_SAFE_INTEGER, "OFF" ) );
    LogLevel.NONE = lock( LogLevel.OFF );

    LogLevel.DEFAULT = LogLevel.INFO;

    function resolveSource( pSource, pError )
    {
        if ( isString( pSource ) )
        {
            return asString( pSource, true );
        }

        let source = firstError( pSource, pError ) || pSource || pError || _mt_str;

        if ( source instanceof Error )
        {
            let stackTrace = new StackTrace( source );

            const fileName = asString( stackTrace.fileName, true );
            const methodName = asString( stackTrace.methodName, true );
            const lineNumber = asString( stackTrace.lineNumber, true );
            const columnNumber = asString( stackTrace.columnNumber, true );

            if ( !(isBlank( fileName ) && isBlank( methodName ) && isBlank( lineNumber ) && isBlank( columnNumber )) )
            {
                let s = isBlank( fileName ) ? _mt_str : (fileName + _colon);
                s += !isBlank( methodName ) ? (methodName + _colon) : _mt_str;
                s += !isBlank( lineNumber ) ? (lineNumber + _colon) : _mt_str;
                s += !isBlank( columnNumber ) ? (columnNumber) : _mt_str;

                if ( !isBlank( s ) )
                {
                    return s;
                }
            }
        }

        switch ( typeof source )
        {
            case _obj:
                if ( isNull( source ) )
                {
                    return _mt_str;
                }

                if ( isEvent( source ) )
                {
                    return asString( source?.target || source?.name || source?.type || _mt_str );
                }

                return objectToString.call( source, source ) || asString( source, true );

            case _fun:
                return source?.name || funcName( source );

            case _num:
            case _str:
                return asString( source );

            default:
                return _mt_str;
        }
    }

    class LogRecord
    {
        #timestamp;

        #level = LogLevel.DEFAULT;

        #source = _mt_str;
        #error = null;
        #message = _mt_str;

        #data = [];

        constructor( pMessage, pLevel, pError, pSource, ...pData )
        {
            this.#timestamp = new Date();

            if ( pMessage instanceof this.constructor )
            {
                this.#copyFrom( pMessage, pLevel, pError, pSource, ...pData );
            }
            else if ( isError( pMessage ) )
            {
                this.#message = pMessage?.message || pMessage?.name || _mt_str;
                this.#error = resolveError( pMessage, pError?.message || pError ) ?? pError;
                this.#level = isError( this.#error ) ? LogLevel.ERROR : LogLevel.resolveLevel( pLevel ) ?? LogLevel.DEFAULT;
                this.#source = resolveSource( pSource, pMessage );
                this.#data = asArray( varargs( ...pData ) ).filter( e => !isString( e ) || !isBlank( e ) );
            }
            else if ( isEvent( pMessage ) || isEvent( pSource ) )
            {
                let evt = firstMatchingType( Event, pMessage ?? pSource, pMessage, pSource ) ?? pMessage ?? pSource;

                let type = evt?.type || evt?.name || S_ERROR;
                let detail = evt?.detail || evt?.data || evt;
                let target = evt?.target || evt;

                this.#message = evt?.message || asString( detail?.message || (isString( evt ) ? asString( evt ) : type) ) || _mt_str;
                this.#level = LogLevel.resolveLevel( detail?.level || pLevel || type || S_ERROR ) || S_ERROR;
                this.#error = resolveError( isError( pError ) ? pError : (evt?.error ?? firstMatchingType( Error, pMessage, pSource ) ?? null), pError?.message );
                this.#source = resolveSource( pSource || detail?.source || target?.name, this.#error || pMessage || pSource );
                this.#data = asArray( varargs( ...(pData || asArray( detail?.data || detail )) ) ).filter( e => !isString( e ) || !isBlank( e ) );
            }
            else
            {
                this.#message = isString( pMessage ) ? asString( pMessage || pError?.message ) || pError?.message : pError?.message || _mt_str;
                this.#level = LogLevel.resolveLevel( pLevel, { level: (isError( pError ) ? LogLevel.ERROR : LogLevel.DEFAULT) } );
                this.#error = (isError( pError ) || isError( pMessage )) ? resolveError( firstError( pError, pMessage, pSource ), (pError?.message || pMessage?.message || this.#message) ) : null;
                this.#source = resolveSource( pSource, pError );
                this.#data = asArray( varargs( ...pData ) ).filter( e => !isString( e ) || !isBlank( e ) );
            }
        }

        get [Symbol.species]()
        {
            return this;
        }

        #copyFrom( pTarget, pLevel, pError, pSource, ...pData )
        {
            this.#timestamp = pTarget?.timestamp || new Date();

            this.#message = asString( pTarget?.message || pTarget ) || _mt_str;

            this.#level = LogLevel.resolveLevel( pLevel || pTarget?.level, { level: pTarget?.level || pLevel } );

            this.#error = isError( pError ) ? pError ?? pTarget?.error : firstError( pTarget?.error, pTarget, pSource ) ?? null;

            this.#source = isString( pSource ) ? resolveSource( pSource || pTarget?.source, this.#error ) : resolveSource( pTarget?.source, pTarget?.error );

            this.#data = unique( asArray( pTarget?.data || pData ).concat( asArray( varargs( ...pData ) ) ) );
        }

        get timestamp()
        {
            return this.#timestamp;
        }

        get level()
        {
            this.#level = LogLevel.resolveLevel( this.#level, { level: LogLevel.DEFAULT } );
            return this.#level;
        }

        get source()
        {
            return resolveSource( this.#source, this.#error ) || this.#source || _mt_str;
        }

        get error()
        {
            return this.#error;
        }

        get stackTrace()
        {
            return this.error?.stackTrace || this.error?.stack || null;
        }

        get stack()
        {
            let s = _mt_str;

            if ( isObject( this.stackTrace ) && !isNull( this.stackTrace ) )
            {
                s = asString( this.stackTrace.stack || this.error?.stack || _mt_str );
            }
            else if ( isString( this.stackTrace ) )
            {
                s = asString( this.stackTrace );
            }

            s = s.replace( this.error?.message || _mt_str, _mt_str );
            s = s.replace( /^Error:\s*/, _mt_str );

            return trimLeadingCharacters( trimLeadingCharacters( s, _crlf, _mt_str ), _lf, _mt_str );
        }

        get message()
        {
            return this.#message;
        }

        get data()
        {
            return asArray( this.#data );
        }

        addData( ...pData )
        {
            this.#data = unique( asArray( this.#data ).concat( ...(asArray( varargs( ...pData ) )) ) );
            return this;
        }

        format( pFormatter )
        {
            if ( pFormatter instanceof LogFormatter || isFunction( pFormatter?.format ) )
            {
                return pFormatter.format( this );
            }

            return [(this.level?.name || this.level), this.timestamp, this.message, this.source, this.error, (this.stack || this.error?.stack), this.error?.message, ...this.data];
        }

        toString()
        {
            const arr = this.format( {} );

            let s = !isBlank( arr[0] ) ? "[" + arr[0] + "] " : _mt_str;
            s += !isBlank( arr[3] ) ? " (" + arr[3] + ") " : _mt_str;
            s += !isBlank( arr[2] ) ? arr[2] : _mt_str;

            if ( !isNull( arr[4] ) )
            {
                s += _mt_str + _lf + _lf + (arr[4]?.name || arr[4]?.type || asString( arr[4] ));
            }

            if ( !isBlank( arr[6] ) )
            {
                s += _mt_str + asString( arr[6] );
            }

            s += _mt_str + _lf + _lf + _lf;

            return s;
        }

        [Symbol.toPrimitive]()
        {
            return this.toString();
        }

        get [Symbol.toStringTag]()
        {
            return `[object LogRecord::`;
        }
    }

    const DEFAULT_TEMPLATE = `[{level}] - [{timestamp}] - [{source}]: {message}`;
    const DEFAULT_ERROR_TEMPLATE = `{errorName}: {errorMessage}{stackTrace}`;

    /**
     * @typedef {Object} LogFormatterOptions
     *
     * @property {string} [template=DEFAULT_TEMPLATE] A string to use as a template when writing a LogRecord.<br>
     *                                                <br>
     *                                                <b>Unlike a template string literal, this cannot contain the normal ${} style tokens.</b>
     *                                                <br>
     *                                                <br>Instead use {variableName} or {argumentPosition}</b>
     *                                                <br>
     *                                                The string will be interpolated in a function
     *                                                in which the following variables will be defined
     *                                                and passed in the following order:<br>
     *                                                timestamp - the formatted DateTime<br>
     *                                                level - the level of the LogRecord<br>
     *                                                message - the message to be logged (not necessarily the same as an error message)<br>
     *                                                source - a string describing the context in which the log message was generated (or the error occurred)
     *
     * @property {string} [errorTemplate=DEFAULT_ERROR_TEMPLATE] A string to use as a template
     *                                                           when writing the error information
     *                                                           from the LogRecord, if there is one.<br>
     *                                                           <br>
     *                                                           <b>Unlike a template string literal, this cannot contain the normal ${} style tokens.</b>
     *                                                           <br>
     *                                                           <br>Instead use {variableName} or {argumentPosition}</b>
     *                                                           <br>
     *                                                           The string will be interpolated in a function
     *                                                           in which the following variables will be defined
     *                                                           and passed in the following order:<br>
     *                                                           errorName - the type or name of the error, if there is an error associated with the LogRecord<br>
     *                                                           errorMessage - the error message, if there is an error associated with the LogRecord<br>
     *                                                           stackTrace - the error stack, if there is an error associated with the LogRecord<br>
     *
     *
     * @property {boolean} [includeStackTrace=true] When the LogRecord includes an error,
     *                                              this property determines whether the stack trace will be logged.<br>
     *
     * @property {Object|function(Date):string} [dateFormatter=null] An object or function
     *                                                               that will format the timestamp if supplied.<br>
     *                                                               <br>
     *                                                               By default, the timestamp will be formatted
     *                                                               by calling the Date's #toLocaleString method.<br>
     *
     * @property {string|Intl.Locale} [locale=en-US] The Locale to use when formatting the timestamp.<br>
     *
     * @property {Object} dateFormattingOptions The options to specify for the Intl.DateFormatter that is used if dateFormatter is not specified
     */

    const DEFAULT_DATE_FORMAT_OPTIONS =
        {
            month: "2-digit",
            day: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            fractionalSecondDigits: 3
        };

    const DEFAULT_LOG_FORMATTER_OPTIONS =
        {
            template: DEFAULT_TEMPLATE,
            errorTemplate: DEFAULT_ERROR_TEMPLATE,
            includeStackTrace: true,
            dateFormatter: null,
            locale: _defaultLocaleString,
            dateFormattingOptions: DEFAULT_DATE_FORMAT_OPTIONS
        };

    class LogFormatter
    {
        #options;

        #locale;

        #template = DEFAULT_TEMPLATE;
        #errorTemplate = DEFAULT_ERROR_TEMPLATE;

        #includeStackTrace = true;

        #dateFormatter;

        #dateFormattingOptions = DEFAULT_DATE_FORMAT_OPTIONS;

        constructor( pOptions = DEFAULT_LOG_FORMATTER_OPTIONS )
        {
            const options = { ...DEFAULT_LOG_FORMATTER_OPTIONS, ...(asObject( pOptions ?? {} )) };

            this.#options = lock( options );

            this.#template = options.template || DEFAULT_TEMPLATE;
            this.#errorTemplate = options.errorTemplate || DEFAULT_ERROR_TEMPLATE;
            this.#includeStackTrace = !!options?.includeStackTrace;
            this.#dateFormatter = options?.dateFormatter;
            this.#dateFormattingOptions = options?.dateFormattingOptions || DEFAULT_DATE_FORMAT_OPTIONS;

            this.#locale = options?.locale instanceof Intl.Locale ? options.locale : new Intl.Locale( options?.locale || _defaultLocaleString );
        }

        get options()
        {
            return { ...DEFAULT_LOG_FORMATTER_OPTIONS, ...(asObject( this.#options ?? {} )) };
        }

        get locale()
        {
            return this.#locale;
        }

        get template()
        {
            return this.#template || DEFAULT_TEMPLATE;
        }

        get errorTemplate()
        {
            return this.#errorTemplate || DEFAULT_ERROR_TEMPLATE;
        }

        get includeStackTrace()
        {
            return !!this.#includeStackTrace;
        }

        get dateFormatter()
        {
            const me = this;

            this.#dateFormatter = (this.#dateFormatter ??
                                   ({
                                       format: ( pDate ) => new Intl.DateTimeFormat( [me.locale], (me.#dateFormattingOptions ?? DEFAULT_DATE_FORMAT_OPTIONS) ).format( pDate )
                                   }));

            if ( isFunction( this.#dateFormatter?.format ) )
            {
                return this.#dateFormatter;
            }
            else if ( isFunction( this.#dateFormatter ) )
            {
                this.#dateFormatter = { format: this.#dateFormatter };
            }

            return this.#dateFormatter ??
                {
                    format: ( pDate ) => new Intl.DateTimeFormat( [me.locale], (me.#dateFormattingOptions || DEFAULT_DATE_FORMAT_OPTIONS) ).format( pDate )
                };
        }

        _populateTemplate( pTimestamp, pLevel, pMessage, pSource )
        {
            let timestamp = asString( isDate( pTimestamp ) ? this.dateFormatter.format( pTimestamp ) : pTimestamp, true );

            let level = ucase( isString( pLevel ) ? asString( pLevel, true ) : pLevel?.name || asString( pLevel, true ) );

            let message = asString( pMessage, true );

            let source = asString( pSource, true );

            let template = this.template.replaceAll( "{timestamp}", timestamp ).replaceAll( "{1}", timestamp );

            if ( !isBlank( level ) )
            {
                template = template.replaceAll( "{level}", level ).replaceAll( "{0}", level );
            }
            else
            {
                template = template.replaceAll( /\[?\{level}]?/g, _mt_str ).replaceAll( /\[?\{0}]?/g, level );
            }

            if ( !isBlank( message ) )
            {
                template = template.replaceAll( "{message}", message ).replaceAll( "{2}", message );
            }
            else
            {
                template = template.replaceAll( /\[?\{message}]?/g, _mt_str ).replaceAll( /\[?\{2}]?/g, message );
            }

            if ( !isBlank( source ) )
            {
                template = template.replaceAll( "{source}", source ).replaceAll( "{3}", source );
            }
            else
            {
                template = template.replaceAll( /\[?\{source}]?/g, _mt_str ).replaceAll( /\[?\{3}]?/g, source );
            }

            template = trimLeadingCharacters( template.trim(), _spc, _mt_str ).replaceAll( /\n +/g, _lf ).replace( /^\s+/, _mt_str );

            const rx = /^((\[\w+])?(\s*)*(-)?)/;

            const matches = rx.exec( template );

            if ( matches?.length > 2 )
            {
                template = template.replace( matches[2], asString( matches[2] ).padEnd( 8, _spc ) );
            }

            return template;
        }

        _populateErrorTemplate( pError, pStackTrace, pErrorMessage )
        {
            let errorName = asString( (pError?.name || pError?.type || _mt_str), true );
            let errorMessage = asString( (pErrorMessage || pError?.message || _mt_str), true );
            let stackTrace = asString( (this.includeStackTrace ? asString( pStackTrace || pError?.stack || _mt_str ) : _mt_str), true );

            if ( isBlank( errorName + errorMessage + stackTrace ) )
            {
                return _mt_str;
            }

            let template = this.errorTemplate;

            if ( !isBlank( errorName ) )
            {
                template = template.replaceAll( "{errorName}", errorName ).replaceAll( "{0}", errorName );
            }
            else
            {
                template = template.replaceAll( /\[?\{errorName}]?/g, _mt_str ).replaceAll( /\[?\{0}]?/g, _mt_str );
            }

            if ( !isBlank( errorMessage ) )
            {
                template = template.replaceAll( "{errorMessage}", errorMessage ).replaceAll( "{1}", errorMessage );
            }
            else
            {
                template = template.replaceAll( /\[?\{errorMessage}]?/g, _mt_str ).replaceAll( /\[?\{1}]?/g, _mt_str );
            }

            if ( !isBlank( stackTrace ) )
            {
                template = template.replaceAll( "{stackTrace}", (_lf + stackTrace) ).replaceAll( "{2}", (_lf + stackTrace) );
            }
            else
            {
                template = template.replaceAll( /\[?\{stackTrace}]?/g, _mt_str ).replaceAll( /\[?\{2}]?/g, _mt_str );
            }

            template = trimLeadingCharacters( template.trim() );

            template = template.replaceAll( /\n +/g, _lf );

            return template;
        }

        format( pLogRecord, pAsString = false )
        {
            const logRecord = pLogRecord instanceof LogRecord ? pLogRecord : new LogRecord( pLogRecord );

            const timestamp = logRecord.timestamp;
            const level = logRecord.level;
            const message = logRecord.message;
            const source = logRecord.source;
            const data = asArray( logRecord.data );

            const error = logRecord.error;
            const stackTrace = logRecord.stack;

            const timestampString = asString( isDate( timestamp ) ? this.dateFormatter.format( timestamp ) : timestamp, true );

            let arr = [];

            const msg = this._populateTemplate( timestampString, level, message, source );

            arr.push( _lf, msg );

            if ( data?.length > 0 )
            {
                arr.push( "[DATA:" );
                arr = arr.concat( ...(asArray( data ).map( ( e, i, a ) => _spc + ((i < (a.length - 1)) ? (e + _comma) : e + "]") )) );
            }

            arr = concatenateConsecutiveStrings( _spc, arr );

            if ( error instanceof Error || !isNull( stackTrace ) )
            {
                const errorMsg = this._populateErrorTemplate( error, stackTrace, error?.message || message );

                if ( !isBlank( errorMsg ) )
                {
                    arr.push( _lf );
                    arr.push( trimLeadingCharacters( errorMsg, _spc, _mt_str ) );
                }
            }

            arr.push( _lf );

            const output = !!pAsString ? arr.join( _mt_str ) : arr;

            return lock( output || arr );
        }

        formatAsString( pLogRecord )
        {
            return this.format( pLogRecord, true );
        }

        formatForConsole( pLogRecord )
        {
            const logRecord = pLogRecord instanceof LogRecord ? pLogRecord : new LogRecord( pLogRecord );

            const timestamp = logRecord.timestamp;
            const level = logRecord.level;
            const message = logRecord.message;
            const source = logRecord.source;
            const error = logRecord.error;
            const data = asArray( logRecord.data );

            return ["[" + ucase( level ) + "]", timestamp, message, source, error, ...data];
        }
    }

    /**
     * The default log formatter, initialized with the default formatter options.<br>
     * <br>
     *
     * @type {LogFormatter}
     * @constant {LogFormatter} DEFAULT_LOG_FORMATTER
     */
    const DEFAULT_LOG_FORMATTER = new LogFormatter( DEFAULT_LOG_FORMATTER_OPTIONS );

    LogFormatter.DEFAULT = DEFAULT_LOG_FORMATTER;

    class LogFilter
    {
        #filterFunction;

        constructor( pFunction )
        {
            if ( pFunction instanceof this.constructor )
            {
                this.#filterFunction = Filters.IS_FILTER( pFunction.filterFunction ) ? pFunction.filterFunction : Filters.IDENTITY;
            }
            else
            {
                this.#filterFunction = Filters.IS_FILTER( pFunction ) ? pFunction : Filters.IDENTITY;
            }
        }

        get filterFunction()
        {
            return Filters.IS_FILTER( this.#filterFunction ) ? this.#filterFunction : Filters.IDENTITY;
        }

        isLoggable( pLogRecord )
        {
            return this.filterFunction( pLogRecord || {} );
        }
    }

    LogFilter.DEFAULT = new LogFilter( Filters.IDENTITY );

    LogFilter.resolve = function( pFilter, pOptions )
    {
        if ( pFilter instanceof LogFilter )
        {
            return pFilter;
        }
        else if ( Filters.IS_FILTER( pFilter ) )
        {
            return new LogFilter( pFilter );
        }

        const options = asObject( pOptions ?? {}, {} );

        return new LogFilter( options.filter || Filters.IDENTITY );
    };

    function resolveFilter( pFilter, pOptions )
    {
        return LogFilter.resolve( pFilter, pOptions );
    }

    /**
     * @typedef {Object} LoggerOptions An object specifying properties used
     *                                 to configure a Logger or a subclass of Logger<br>
     *
     * @property {LogFormatter|function} logFormatter An object with a format method or function<br>
     *                                                that takes a LogRecord<br>
     *                                                and returns a string or an array to be written to the log.<br>
     *
     * @property {LogFormatterOptions} [logFormatterOptions=DEFAULT_LOG_FORMATTER_OPTIONS] An object to provide global defaults for a Logger or subclass of Logger<br>
     *
     * @property {boolean} [asynchronous=false] Specifies whether to perform logging operations synchronously or asynchronously<br>
     *
     * @property {boolean} [buffered=false] Specifies whether to temporarily store log messages until the bufferInterval has passed<br>
     *
     * @property {number} [bufferIntervalMs=60_000] The number of milliseconds to wait before writing buffered log messages<br>
     *                                              Has no effect if buffered is false
     *
     * @property {LogFilter|function(LogRecord):boolean} [filter=Filters.IDENTITY] A LogFilter or a filter function<br>
     *                                              whose return value will determine
     *                                              whether a log message is written or discarded.
     *
     * @property {LogLevel|string|number} level The finest-grained LogLevel this logger will log.<br>
     *                                          <br>
     *                                          For example, specifying LogLevel.WARN will allow this Logger
     *                                          to log messages marked as warnings or errors, <br>
     *                                          but messages marked as informational, debugging, or trace<br>
     *                                          will be ignored
     *
     * @property {ExecutionMode} [mode=ExecutionMode.CURRENT] The execution mode that determines debugging-related behaviors<br>
     *
     * @property {boolean} echoToConsole When true, anything written to the logger is also written to the console
     *
     */

    /**
     * Default set of options for constructing a Logger
     * @type {LoggerOptions}
     */
    const DEFAULT_LOGGER_OPTIONS = lock( {
                                             asynchronous: false,
                                             buffered: false,
                                             bufferIntervalMs: 30_000,
                                             filter: Filters.IDENTITY,
                                             level: LogLevel.DEFAULT,
                                             logFormatterOptions: DEFAULT_LOG_FORMATTER_OPTIONS,
                                             logFormatter: DEFAULT_LOG_FORMATTER,
                                             mode: ExecutionMode.CURRENT || ExecutionMode.DEFAULT
                                         } );

    function resolveFormatter( pLogFormatter, pOptions = DEFAULT_LOG_FORMATTER_OPTIONS )
    {
        const options = { ...DEFAULT_LOG_FORMATTER_OPTIONS, ...(asObject( pOptions || {} )) };

        if ( isNull( pLogFormatter ) )
        {
            return new LogFormatter( options );
        }

        if ( pLogFormatter instanceof LogFormatter || (isObject( pLogFormatter ) && isFunction( pLogFormatter?.format )) )
        {
            return pLogFormatter;
        }

        if ( isFunction( pLogFormatter ) && pLogFormatter.length === 1 )
        {
            return {
                format: pLogFormatter
            };
        }

        return new LogFormatter( options );
    }

    class Logger extends ILogger
    {
        #options;
        #loggers = [];

        #filter = Filters.IDENTITY;

        #asynchronous = false;
        #buffered = false;
        #bufferIntervalMs = 30_000;

        #buffer = [];
        #bufferTimer;

        #level = LogLevel.DEFAULT;
        #logFormatterOptions = DEFAULT_LOG_FORMATTER_OPTIONS;
        #logFormatter = DEFAULT_LOG_FORMATTER;

        #echoToConsole = false;

        #enabled = true;

        constructor( pOptions = DEFAULT_LOGGER_OPTIONS, ...pLoggers )
        {
            super( pOptions?.id, pOptions?.name, populateOptions( pOptions, DEFAULT_LOGGER_OPTIONS ) );

            const options = populateOptions( pOptions || {}, DEFAULT_LOGGER_OPTIONS || {} );

            this.#options = lock( options );

            this.#loggers = asArray( varargs( ...pLoggers ) );

            this.#filter = new LogFilter( options.filter || Filters.IDENTITY );

            this.#asynchronous = options.asynchronous || false;
            this.#buffered = options.buffered || false;
            this.#bufferIntervalMs = asInt( options.bufferIntervalMs || this.#bufferIntervalMs, 30_000 );

            this.#level = LogLevel.resolveLevel( options.level || LogLevel.DEFAULT ) || LogLevel.DEFAULT;

            this.#logFormatterOptions = populateOptions( options.logFormatterOptions || {}, DEFAULT_LOG_FORMATTER_OPTIONS );
            this.#logFormatter = resolveFormatter( options.logFormatter || new LogFormatter( this.#logFormatterOptions ) ) || new LogFormatter( this.#logFormatterOptions );

            this.#echoToConsole = this.#options.echoToConsole;
        }

        get options()
        {
            return lock( populateOptions( this.#options || {}, DEFAULT_LOGGER_OPTIONS ) );
        }

        get level()
        {
            this.#level = LogLevel.resolveLevel( this.#level, this.options ) || LogLevel.DEFAULT;
            return this.#level;
        }

        set level( pLevel )
        {
            this.#level = LogLevel.resolveLevel( pLevel || this.#level, this.options ) || this.#level || LogLevel.DEFAULT;
        }

        get logFormatterOptions()
        {
            return populateOptions( this.#logFormatterOptions, DEFAULT_LOG_FORMATTER_OPTIONS );
        }

        get logFormatter()
        {
            const formatterOptions = this.logFormatterOptions;
            return resolveFormatter( this.#logFormatter, formatterOptions ) || new LogFormatter( formatterOptions );
        }

        resolveLogFormatter( pLogFormatter, pOptions )
        {
            return resolveFormatter( pLogFormatter, pOptions ) || new LogFormatter( pOptions );
        }

        get filter()
        {
            if ( this.#filter instanceof LogFilter )
            {
                return this.#filter;
            }
            else if ( Filters.IS_FILTER( this.#filter ) )
            {
                this.#filter = new LogFilter( this.#filter );
            }
            return this.#filter;
        }

        get loggers()
        {
            return asArray( this.#loggers );
        }

        get asynchronous()
        {
            return this.#asynchronous;
        }

        get buffered()
        {
            return this.#buffered;
        }

        get bufferIntervalMs()
        {
            return Math.max( 1_000, asInt( this.#bufferIntervalMs, 30_000 ) );
        }

        get buffer()
        {
            return this.#buffer;
        }

        get bufferTimer()
        {
            return this.#bufferTimer;
        }

        get echoToConsole()
        {
            return this.#echoToConsole;
        }

        isEnabledFor( pLevel )
        {
            const thisLevel = LogLevel.resolveLevel( this.level );
            const evalLevel = LogLevel.resolveLevel( pLevel );

            return thisLevel.isEnabled( evalLevel );
        }

        log( pLogRecord, ...pExtra )
        {
            this._traceIf( pLogRecord, ...pExtra );

            let { logRecord, level, methodName } = this._resolveLogArgs( pLogRecord );

            if ( this.isEnabledFor( level ) )
            {
                logRecord = this._addData( logRecord, ...pExtra );

                for( let logger of [...(this.loggers), this] )
                {
                    if ( (this === logger && this.loggers.length > 0) || Logger.isDisabled( logger, level ) )
                    {
                        continue;
                    }

                    const loggerFunction = logger?.["writeLogRecord"];

                    if ( isFunction( loggerFunction ) )
                    {
                        try
                        {
                            if ( isAsyncFunction( loggerFunction ) )
                            {
                                logger.writeLogRecord( logRecord ).then( no_op ).catch( konsole.error );
                            }
                            else
                            {
                                // noinspection JSIgnoredPromiseFromCall
                                logger.writeLogRecord( logRecord );
                            }
                        }
                        catch( ex )
                        {
                            konsole.error( ex );
                        }
                    }
                    else
                    {
                        const method = logger[methodName];

                        if ( isFunction( method ) )
                        {
                            let args = asArray( isFunction( logRecord?.format ) ? logRecord.format( this.logFormatter ) : this.logFormatter?.format( logRecord ) );
                            method.call( logger, ...args );
                        }
                    }
                }

                this._echo( methodName, logRecord );
            }
        }

        _resolveLogArgs( pLogRecord )
        {
            let logRecord = pLogRecord instanceof LogRecord ? pLogRecord : new LogRecord( pLogRecord );

            let level = LogLevel.getLevel( logRecord?.level || this.level || S_ERROR ) || this.level;

            let methodName = lcase( (level instanceof LogLevel) ? level.name || asString( level ) : lcase( asString( level, true ) ) );

            return { logRecord, level, methodName };
        }

        static isDisabled( pLogger, pLevel )
        {
            let level = LogLevel.resolveLevel( pLevel );
            return isFunction( pLogger?.isEnabledFor ) && !pLogger.isEnabledFor( level );
        }

        _addData( pLogRecord, ...pData )
        {
            const logRecord = ( !isNull( pLogRecord ) && pLogRecord instanceof LogRecord) ? pLogRecord : new LogRecord( pLogRecord, this.level, null, null, ...pData );

            const extraData = asArray( varargs( ...pData ) );

            if ( extraData?.length > 0 )
            {
                logRecord.addData( ...extraData );
            }

            return logRecord;
        }

        _echo( pMethod, pLogRecord )
        {
            if ( this.#echoToConsole )
            {
                try
                {
                    let format = this.logFormatter?.formatForConsole || this.logFormatter?.format;
                    format = isFunction( format ) && format.length >= 1 ? format : ( pArg ) => asString( pArg );
                    konsole[pMethod].call( konsole, (format.call( (this.logFormatter || this), pLogRecord )) );
                }
                catch( ex )
                {
                    //ignored
                }
            }
        }

        _traceIf( pLogRecord, ...pExtra )
        {
            try
            {
                if ( this.traceEnabled || this.mode?.traceEnabled )
                {
                    konsole.trace( "Logger::log", pLogRecord, ...pExtra );
                }
            }
            catch( ex )
            {
                // ignore this
            }
        }

        async logAsync( pLogRecord )
        {
            let me = this;
            let logRecord = pLogRecord || {};
            let func = async() =>
            {
                me.log( logRecord );
            };
            func.then( no_op ).catch( konsole.error );
        }

        info( ...pArgs )
        {
            // should be implemented by subclasses that are added to this instance
            if ( this.loggers.length <= 0 )
            {
                konsole.info( ...pArgs );
            }
        }

        warn( ...pArgs )
        {
            // should be implemented by subclasses that are added to this instance
            if ( this.loggers.length <= 0 )
            {
                konsole.warn( ...pArgs );
            }
        }

        error( ...pArgs )
        {
            // should be implemented by subclasses that are added to this instance
            if ( this.loggers.length <= 0 )
            {
                konsole.error( ...pArgs );
            }
        }

        debug( ...pArgs )
        {
            // should be implemented by subclasses that are added to this instance
            if ( this.loggers.length <= 0 )
            {
                konsole.debug( ...pArgs );
            }
        }

        trace( ...pArgs )
        {
            // should be implemented by subclasses that are added to this instance
            if ( this.loggers.length <= 0 )
            {
                konsole.trace( ...pArgs );
            }
        }

        isLoggable( pLogRecord )
        {
            let loggable = true;

            let logRecord = pLogRecord || {};

            if ( this.filter instanceof LogFilter )
            {
                loggable = this.filter.isLoggable( logRecord );
            }
            else if ( Filters.IS_FILTER( this.filter ) )
            {
                loggable = this.filter( logRecord );
            }

            return loggable;
        }

        processBuffer()
        {
            if ( this.traceEnabled || this.mode?.traceEnabled )
            {
                konsole.trace( "Logger::processBuffer", this.buffer );
            }

            while ( this.buffer?.length > 0 )
            {
                const logRecord = this.buffer.shift();
                if ( this.asynchronous )
                {
                    this.logAsync( logRecord ).then( no_op ).catch( ignore );
                }
            }

            this.#bufferTimer = null;
        }

        processEvent( pEvent, ...pArgs )
        {
            if ( this.traceEnabled || this.mode?.traceEnabled || pEvent?.traceEnabled )
            {
                konsole.trace( "Logger::processEvent", pEvent, ...pArgs );
            }

            const logRecord = new LogRecord( pEvent );

            if ( !this.isLoggable( logRecord ) )
            {
                return;
            }

            if ( this.buffered )
            {
                const me = this;

                this.buffer.push( logRecord );

                function flushBuffer()
                {
                    me.processBuffer();
                }

                this.bufferTimer = this.bufferTimer || setTimeout( flushBuffer, this.bufferIntervalMs );

                return;
            }

            this.log( logRecord, ...pArgs );
        }

        async handleEventAsync( pEvent, ...pArgs )
        {
            if ( !this.enabled )
            {
                return Promise.reject( new Error( "Logger is disabled" ) );
            }

            const me = this;
            const event = pEvent || {};
            const args = asArray( pArgs );

            const func = async() =>
            {
                me.processEvent.call( me, event, ...args );
            };

            setTimeout( func, 20 );
        }

        handleEvent( pEvent, ...pExtra )
        {
            if ( this.enabled )
            {
                try
                {
                    super.handleEvent( pEvent, ...pExtra );
                }
                catch( ex )
                {
                    // ignored; but we don't want a bug in a superclass to affect us.
                }

                if ( this.asynchronous )
                {
                    this.handleEventAsync( pEvent, ...pExtra ).then( no_op ).catch( ignore );
                }
                else
                {
                    this.processEvent( pEvent, ...pExtra );
                }
            }
        }

        onError( pError, ...pArgs )
        {
            let detail = pError;

            if ( pError instanceof Error )
            {
                detail = {
                    error: pError,
                    message: pError.message,
                    stackTrace: pError.stackTrace || pError.stack || _mt_str,
                    level: S_ERROR,
                    extra: pArgs
                };
            }

            if ( pError instanceof Event )
            {
                this.handleEvent( pError, ...pArgs );
            }
            else
            {
                this.handleEvent( new CustomEvent( S_ERROR, { detail } ), ...pArgs );
            }
        }

        disable()
        {
            this.#enabled = false;
        }

        enable()
        {
            this.#enabled = true;
        }

        get enabled()
        {
            return this.#enabled;
        }
    }

    class AsyncLogger extends Logger
    {
        constructor( pOptions = DEFAULT_LOGGER_OPTIONS, ...pLoggers )
        {
            super( pOptions, ...pLoggers );
        }

        get asynchronous()
        {
            return true;
        }
    }

    class BufferedLogger extends Logger
    {
        constructor( pOptions = DEFAULT_LOGGER_OPTIONS, ...pLoggers )
        {
            super( pOptions, ...pLoggers );
        }

        get buffered()
        {
            return true;
        }
    }

    class ConsoleLogger extends Logger
    {
        constructor( pOptions = DEFAULT_LOGGER_OPTIONS )
        {
            super( pOptions );
        }

        info( ...pArgs )
        {
            konsole.info( ...pArgs );
        }

        warn( ...pArgs )
        {
            konsole.warn( ...pArgs );
        }

        error( ...pArgs )
        {
            konsole.error( ...pArgs );
        }

        debug( ...pArgs )
        {
            konsole.debug( ...pArgs );
        }

        trace( ...pArgs )
        {
            konsole.trace( ...pArgs );
        }
    }

    /**
     * This class defines a no_op 'logger' to indicate that logging is not required.
     * It is useful for passing to methods or functions that require or expect an instance of ILogger
     */
    class NullLogger extends ILogger
    {
        constructor()
        {
            super();
        }

        static get [Symbol.species]()
        {
            return this;
        }

        _log( pLevel, ...pData )
        {
            // no_op for the null logger
        }

        log()
        {
            no_op();
        }

        info()
        {
            no_op();
        }

        warn()
        {
            no_op();
        }

        error()
        {
            no_op();
        }

        debug()
        {
            no_op();
        }

        trace()
        {
            no_op();
        }

        async _appendToFile( ...pData )
        {
            no_op();
        }

        clone()
        {
            return new this.constructor[Symbol.species]();
        }
    }

    const NULL_LOGGER = new NullLogger();

    const SIMPLE_LOGGER_LEVELS = lock( [LOG, INFO, WARN, ERROR, DEBUG, TRACE] );

    const SIMPLE_LOGGER_DEFAULT_LEVEL = lcase( SIMPLE_LOGGER_LEVELS[0] );

    class SimpleLoggerOptions
    {
        #levels = [];
        #addFormatting = true;
        #logEmptyMessages = false;
        #addFormattingToEmptyMessages = false;
        #emitEvents = false;

        constructor( pLevels,
                     pAddFormatting = true,
                     pLogEmptyMessages = false,
                     pAddFormattingToEmptyMessages = false,
                     pEmitEvents = false )
        {
            this.#levels.push( ...([...(asArray( pLevels ?? [] ))]) );

            if ( $ln( this.#levels ) <= 0 )
            {
                this.#levels.push( LOG, INFO, WARN, ERROR );
            }

            this.#levels = asArray( this.#levels ).flat().map( e => lcase( asString( e, true ) ) ).filter( e => SIMPLE_LOGGER_LEVELS.includes( e ) );

            this.#addFormatting = !!pAddFormatting;
            this.#logEmptyMessages = !!pLogEmptyMessages;
            this.#addFormattingToEmptyMessages = this.#logEmptyMessages && !!pAddFormattingToEmptyMessages;
            this.#emitEvents = !!pEmitEvents;
        }

        get levels()
        {
            return lock( [...(asArray( this.#levels ?? [LOG, INFO, WARN, ERROR] ))] );
        }

        get addFormatting()
        {
            return !!this.#addFormatting;
        }

        get logEmptyMessages()
        {
            return !!this.#logEmptyMessages;
        }

        get addFormattingToEmptyMessages()
        {
            return this.logEmptyMessages && !!this.#addFormattingToEmptyMessages;
        }

        get emitEvents()
        {
            return !!this.#emitEvents;
        }

        toLiteral()
        {
            let obj =
                {
                    levels: lock( [...(asArray( this.levels ?? [] ))].map( e => lcase( asString( e, true ) ) ) ),
                    addFormatting: this.addFormatting,
                    logEmptyMessages: this.logEmptyMessages,
                    addFormattingToEmptyMessages: this.addFormattingToEmptyMessages,
                    emitEvents: this.emitEvents
                };

            return { ...obj };
        }
    }

    const DEFAULT_SIMPLE_LOGGER_OPTIONS = lock( new SimpleLoggerOptions( [LOG, INFO, WARN, ERROR], true, true, false, false ) );

    const VERBOSE_SIMPLE_LOGGER_OPTIONS = lock( new SimpleLoggerOptions( [LOG, INFO, WARN, ERROR, DEBUG, TRACE], true, true, true, true ) );


    /**
     * This will be dynamically bound to SimpleLogger and its subclasses
     *
     * @param pLevel
     * @param pData
     */
    function dispatch( pLevel, ...pData )
    {
        if ( this.emitEvents && asArray( this.levels ).includes( pLevel ) )
        {
            const date = new Date();

            const data = [...asArray( pData || [] )];

            const moduleEvent = new ModuleEvent( pLevel,
                                                 data,
                                                 {
                                                     date,
                                                     logger: this,
                                                     message: data.join( "\n" )
                                                 } );

            attemptSilent( () => this.dispatchEvent( moduleEvent ) );
        }
    }

    const resolveLogSourceName = function( pSource )
    {
        let s = isNull( pSource ) ? _mt : pSource;

        if ( isNonNullObject( s ) || isJsonObject( s ) )
        {
            let source = asObject( s );

            if ( source instanceof SimpleLogger )
            {
                const origin = asString( source?.origin, true );
                if ( !isBlank( origin ) )
                {
                    return origin;
                }
            }

            if ( isArray( source ) )
            {
                source = asArray( source );

                if ( ($ln( source ) < 1 || source.every( e => _ud === typeof e )) )
                {
                    source = asString( s, true ).replace( /^\[/, _mt ).replace( /]$/, _mt );
                    return `[${source}]`;
                }
                else
                {
                    source = source.every( e => isString( e ) ) ? source.join( _mt ) : source.filter( e => !isNull( e ) );
                    if ( isString( source ) )
                    {
                        return asString( source, true );
                    }
                }
            }

            const id = attempt( () => source?.id || source?.name || readProperty( source, "id", "name", "instanceId" ) );

            const suffix = isBlank( id ) ? _mt : (" (" + asString( id, true ) + ")");

            s = (asString( getClassName( source ) || getClass( source ), true ) + suffix);

            if ( !isBlank( s ) )
            {
                return s;
            }

            if ( isFunction( source.toString ) )
            {
                s = attempt( () => source.toString() );

                if ( !isBlank( s ) )
                {
                    s += suffix;

                    return s;
                }
            }

            s = asString( source, true );
        }

        return asString( s || (asString( isNonNullObject( pSource ) ? getClassName( pSource ) || objectToString( pSource ) : asString( pSource, true ) )), true );
    };

    function resolveSimpleLoggerOptions( pOptions, pArguments )
    {
        let options = { ...(asObject( DEFAULT_SIMPLE_LOGGER_OPTIONS.toLiteral() )) };

        if ( isArray( pOptions ) || isString( pOptions ) )
        {
            if ( isJsonObject( pOptions ) )
            {
                options = { ...(asObject( options )), ...(asObject( pOptions ) ?? {}) };
            }
            else if ( isJsonArray( pOptions ) )
            {
                options.args = options.levels = asArray( attempt( () => parseJson( pOptions ) ) ?? [] ).filter( e => SIMPLE_LOGGER_LEVELS.includes( e ) );
            }
            else
            {
                let args = [...(asArray( pOptions ?? [] ))].filter( e => isString( e ) && SIMPLE_LOGGER_LEVELS.includes( lcase( e ) ) );
                options.args = options.levels = asArray( args ?? [] );
            }
        }
        else if ( isNonNullObject( pOptions ) )
        {
            options = { ...(asObject( options )), ...(asObject( toObjectLiteral( pOptions, { respectToLiteralMethod: false } ) )) };
        }

        options.levels = asArray( options.levels ?? options.args ).filter( e => isString( e ) && SIMPLE_LOGGER_LEVELS.includes( lcase( e ) ) );

        if ( pArguments )
        {
            try
            {
                options.levels = [...(asArray( options.levels )), ...(asArray( [...pArguments].slice( 2 ) ).flat())].filter( e => isString( e ) && SIMPLE_LOGGER_LEVELS.includes( lcase( e ) ) );
                options.levels = asArray( options.levels ?? options.args ).filter( e => isString( e ) && SIMPLE_LOGGER_LEVELS.includes( lcase( e ) ) );
                options.levels = unique( asArray( options.levels ) );
            }
            catch( ex )
            {
                console.error( ex );
            }
        }

        if ( options?.source ?? options?.origin )
        {
            options.source = resolveLogSourceName( options?.source ?? options?.origin ?? options );
        }

        return options;
    }

    /**
     * A very simple wrapper for the console (or another console-like object).
     * Prepends the level and timestamp to the message(s) being logged.
     *
     * If this is instantiated with a logger other than the console, alias konsole,
     * the calls to the logging methods are delegated to that logger
     * without any additional formatting specified or values prepended to the message(s)
     */
    class SimpleLogger extends ConditionalLogger
    {
        #zTarget = new EventTarget();

        #origin = _mt;

        #emitEvents = false;

        /**
         * Constructs an instance of the class and initializes the logger and (optional) log file path.
         *
         * @param {ILogger} [pLogger=konsole] - The logger instance to use. Defaults to `konsole` if not provided.
         *
         * @param {Object|DEFAULT_SIMPLE_LOGGER_OPTIONS} pOptions An object used to configure properties of the logger
         *
         * @return {SimpleLogger} A new instance of the SimpleLogger class.
         */
        constructor( pLogger = konsole, pOptions = DEFAULT_SIMPLE_LOGGER_OPTIONS )
        {
            super( pLogger, resolveSimpleLoggerOptions( pOptions ?? DEFAULT_SIMPLE_LOGGER_OPTIONS, [...arguments] ) );

            const options =
                {
                    ...(asObject( DEFAULT_SIMPLE_LOGGER_OPTIONS.toLiteral() )),
                    ...(toObjectLiteral( resolveSimpleLoggerOptions( pOptions ) ))
                };

            const source = !isNull( options.source ?? options.origin ) ?
                           attempt( () => resolveLogSourceName( options.source ?? options.origin ?? options ) ) :
                           _mt;

            if ( !isBlank( source ) )
            {
                this.#origin = source;

                this.addSource = function( ...pMsg )
                {
                    let arr = [...pMsg];

                    if ( !isBlank( source ) )
                    {
                        arr.unshift( source + " :: " );
                    }

                    return [...arr];

                }.bind( this );
            }

            attempt( () => delegateTo( this, this.#zTarget ) );
        }

        static get [Symbol.species]()
        {
            return this;
        }

        get logger()
        {
            return ToolBocksModule.resolveLogger( super.logger,
                                                  ToolBocksModule.getGlobalLogger(),
                                                  toolBocksModule.logger,
                                                  konsole,
                                                  console ) ?? console;
        }

        get origin()
        {
            return asString( this.#origin, true );
        }

        get source()
        {
            return resolveLogSourceName( this.#origin ) || resolveLogSourceName( this ) || _mt;
        }

        get emitEvents()
        {
            return !!this.#emitEvents;
        }

        log( ...pData )
        {
            attemptSilent( () => super.log( ...pData ) );
            this.emitEvents && dispatch.call( this, LOG, ...pData );
        }

        info( ...pData )
        {
            attemptSilent( () => super.info( ...pData ) );
            this.emitEvents && dispatch.call( this, INFO, ...pData );
        }

        warn( ...pData )
        {
            attemptSilent( () => super.warn( ...pData ) );
            this.emitEvents && dispatch.call( this, WARN, ...pData );
        }

        error( ...pData )
        {
            attemptSilent( () => super.error( ...pData ) );
            dispatch.call( this, ERROR, ...pData );
        }

        debug( ...pData )
        {
            attemptSilent( () => super.debug( ...pData ) );
            this.emitEvents && dispatch.call( this, DEBUG, ...pData );
        }

        trace( ...pData )
        {
            attemptSilent( () => super.trace( ...pData ) );
            this.emitEvents && dispatch.call( this, TRACE, ...pData );
        }

        clone()
        {
            return new SimpleLogger( this.logger, this.options );
        }

        cloneFor( pComponent )
        {
            const source = resolveLogSourceName( pComponent ) || asString( pComponent, true );
            const options = { ...(asObject( this.options ?? DEFAULT_SIMPLE_LOGGER_OPTIONS )), source };
            return new SimpleLogger( this.logger, (options ?? { source }) );
        }

        toLiteral()
        {
            const o = (super.toLiteral() ?? {});
            const obj = { ...(o ?? super.toLiteral() ?? {}) };

            obj.log = this.log.bind( obj );
            obj.info = this.info.bind( obj );
            obj.warn = this.warn.bind( obj );
            obj.debug = this.debug.bind( obj );
            obj.error = this.error.bind( obj );
            obj.trace = this.trace.bind( obj );

            obj.origin = this.origin;
            obj.source = this.source;
            obj.emitEvents = this.emitEvents;

            obj.addSource = this.addSource.bind( obj );

            obj.log = function( ...pData )
            {
                attemptSilent( () => o.log( ...pData ) );
                (obj ?? this).emitEvents && dispatch.call( (obj ?? this), LOG, ...pData );
            };

            obj.info = function( ...pData )
            {
                attemptSilent( () => o.info( ...pData ) );
                (obj ?? this).emitEvents && dispatch.call( (obj ?? this), INFO, ...pData );
            };

            obj.warn = function( ...pData )
            {
                attemptSilent( () => o.warn( ...pData ) );
                (obj ?? this).emitEvents && dispatch.call( (obj ?? this), WARN, ...pData );
            };

            obj.error = function( ...pData )
            {
                attemptSilent( () => o.error( ...pData ) );
                (obj ?? this).emitEvents && dispatch.call( (obj ?? this), ERROR, ...pData );
            };

            obj.debug = function( ...pData )
            {
                attemptSilent( () => o.debug( ...pData ) );
                (obj ?? this).emitEvents && dispatch.call( (obj ?? this), DEBUG, ...pData );
            };

            obj.trace = function( ...pData )
            {
                attemptSilent( () => o.trace( ...pData ) );
                (obj ?? this).emitEvents && dispatch.call( (obj ?? this), TRACE, ...pData );
            };


            return lock( obj );
        }
    }

    SimpleLogger.LEVELS = lock( ConditionalLogger.LEVELS );

    SimpleLogger.resolveLogSourceName = resolveLogSourceName;

    const SIMPLE_LOGGER = new SimpleLogger( konsole );

    async function dbg( ...pData )
    {
        SIMPLE_LOGGER.debug( ...pData );
    }

    function unwrapSimpleLogger( pLogger )
    {
        let logger = ToolBocksModule.resolveLogger( pLogger, ToolBocksModule.getGlobalLogger(), SIMPLE_LOGGER );

        const iterationCap = new IterationCap( 8 );

        while ( isNonNullObject( logger ) &&
                isNonNullObject( logger?.logger ) &&
                (logger instanceof SimpleLogger) &&
                !iterationCap.reached )
        {
            // this does not loop forever due to use of IterationCap
            logger = logger?.logger ?? logger;
        }

        return ToolBocksModule.resolveLogger( logger, ToolBocksModule.getGlobalLogger(), SIMPLE_LOGGER );
    }

    SimpleLogger.from = function( pData )
    {
        const data = asObject( pData );

        if ( isNonNullObject( data ) )
        {
            if ( data instanceof SimpleLogger )
            {
                return data;
            }

            if ( ToolBocksModule.isLogger( data ) )
            {
                return new SimpleLogger( data );
            }
        }

        return new SimpleLogger( ToolBocksModule.resolveLogger( ToolBocksModule.getGlobalLogger(), konsole, console ) );
    };

    class SourcedSimpleLogger extends SimpleLogger
    {
        #source;

        constructor( pLogger, pSource, pOptions )
        {
            super( unwrapSimpleLogger( pLogger ),
                   {
                       ...DEFAULT_SIMPLE_LOGGER_OPTIONS,
                       ...toObjectLiteral( pOptions ?? DEFAULT_SIMPLE_LOGGER_OPTIONS, { respectToLiteralMethod: false } ),
                       source: resolveLogSourceName( pSource ?? pOptions?.source ?? pLogger?.source ?? pOptions ?? pLogger )
                   } );

            this.#source = resolveLogSourceName( pSource ?? pOptions?.source ?? pLogger?.source ?? pOptions ?? pLogger ?? super.source );
        }

        resolveSourceName( pSource )
        {
            let s = resolveLogSourceName( pSource ?? this.#source ?? this.origin );

            if ( isBlank( s ) )
            {
                s = `[${getClassName( this )} missing source/origin]`;
            }
            else
            {
                this.#source = s;
            }

            return s;
        }

        get source()
        {
            const source = this.#source ?? this.origin ?? super.source;

            return this.resolveSourceName( source ?? this.#source );
        }
    }

    function unwrapSourcedSimpleLogger( pLogger )
    {
        let logger = ToolBocksModule.resolveLogger( pLogger, ToolBocksModule.getGlobalLogger(), SIMPLE_LOGGER );

        const iterationCap = new IterationCap( 8 );

        while ( isNonNullObject( logger ) &&
                isNonNullObject( logger?.logger ) &&
                (logger instanceof SourcedSimpleLogger) &&
                !iterationCap.reached )
        {
            // this does not loop forever due to use of IterationCap
            logger = logger?.logger ?? logger;
        }

        return SimpleLogger.from( ToolBocksModule.resolveLogger( logger, ToolBocksModule.getGlobalLogger(), SIMPLE_LOGGER ) );
    }

    SourcedSimpleLogger.LEVELS = lock( SimpleLogger.LEVELS );

    SourcedSimpleLogger.resolveLogSourceName = resolveLogSourceName;

    SourcedSimpleLogger.adapt = function( pLogger, pSource, pOptions )
    {
        const sourceName = resolveLogSourceName( pSource ?? pOptions?.source ?? pLogger?.source ?? pLogger?.origin ?? pOptions ?? pLogger );

        let options =
            {
                ...(asObject( pOptions ?? {} )),
                source: sourceName,
                origin: sourceName
            };

        if ( isNonNullObject( pLogger ) && pLogger instanceof SimpleLogger )
        {
            if ( (resolveLogSourceName( readProperty( pLogger, "source", "origin" ) ) === sourceName) &&
                 isFunction( pLogger?.addSource ) )
            {
                return pLogger;
            }

            const logger = (asObject( pLogger ?? {} ) instanceof SourcedSimpleLogger) ?
                           attempt( () => unwrapSourcedSimpleLogger( pLogger ) ) :
                           attempt( () => unwrapSimpleLogger( pLogger ) );

            if ( ToolBocksModule.isLogger( logger ) )
            {
                return new SourcedSimpleLogger( logger, sourceName, options );
            }
        }

        let logger = ToolBocksModule.resolveLogger( pLogger, ToolBocksModule.getGlobalLogger() ) ??
                     new SimpleLogger( (pLogger ?? konsole ?? console), options );

        if ( isNonNullObject( logger ) )
        {
            if ( logger instanceof SimpleLogger )
            {
                if ( resolveLogSourceName( logger.source ) === sourceName && isFunction( logger.addSource ) )
                {
                    return logger;
                }

                const iterationCap = new IterationCap( 8 );

                while ( isNonNullObject( logger ) && (logger instanceof SimpleLogger) && !iterationCap.reached )
                {
                    if ( resolveLogSourceName( logger.source ) === sourceName && isFunction( logger.addSource ) )
                    {
                        return logger;
                    }

                    attempt( () => logger = logger?.logger ?? logger );
                }

                logger = ToolBocksModule.resolveLogger( logger,
                                                        ToolBocksModule.getGlobalLogger(),
                                                        new SimpleLogger( pLogger ?? konsole ?? console, options ) );

                return new SourcedSimpleLogger( logger, sourceName, options );
            }

            logger = ToolBocksModule.resolveLogger( logger, new SimpleLogger( pLogger ?? konsole ?? console, options ) );

            if ( isNonNullObject( logger ) && logger instanceof SourcedSimpleLogger )
            {
                return logger;
            }

            options =
                {
                    ...(asObject( options ?? pOptions ?? {} )),
                    ...(asObject( logger.options ?? {} )),
                    source: sourceName,
                    origin: sourceName
                };

            logger = new SourcedSimpleLogger( (logger ?? konsole ?? console), sourceName, options );

            return ToolBocksModule.resolveLogger( logger, pLogger, ToolBocksModule.getGlobalLogger() ) ??
                   new SourcedSimpleLogger( (pLogger ?? konsole ?? console), sourceName, options );
        }

        return new SourcedSimpleLogger( new SimpleLogger( konsole ?? console ), pSource, pOptions );
    };

    class SimpleAsynchronousLogger extends SimpleLogger
    {
        #delay = 128;

        constructor( pLogger, pOptions )
        {
            super( pLogger, pOptions );

            let opts = asObject( pOptions ?? this.options );

            this.#delay = clamp( asInt( opts.delay ?? this.#delay, this.#delay ), 10, 30_000 );
        }

        get delay()
        {
            this.#delay = clamp( asInt( this.#delay, 128 ), 10, 30_000 );
            return asInt( this.#delay );
        }

        async _log( pLevel, ...pData )
        {
            const level = lcase( asString( pLevel || LOGGER_METHODS.LOG ), true );

            const data = asArray( pData );

            return (ERROR === level) ? setImmediate( () => super[level]( ...data ) ) : setTimeout( () => super[level]( ...data ), (this.delay || 128) );
        }

        async log( ...pData )
        {
            return this._log( LOGGER_METHODS.LOG, ...pData );
        }

        async info( ...pData )
        {
            return this._log( LOGGER_METHODS.INFO, ...pData );
        }

        async warn( ...pData )
        {
            return this._log( LOGGER_METHODS.WARN, ...pData );
        }

        async error( ...pData )
        {
            return this._log( LOGGER_METHODS.ERROR, ...pData );
        }

        async debug( ...pData )
        {
            return this._log( LOGGER_METHODS.DEBUG, ...pData );
        }

        async trace( ...pData )
        {
            return this._log( LOGGER_METHODS.TRACE, ...pData );
        }
    }

    SimpleAsynchronousLogger.LEVELS = lock( SimpleLogger.LEVELS );

    const SIMPLE_ASYNC_LOGGER = new SimpleAsynchronousLogger( konsole );

    class CallTrace
    {
        #target;
        #method;
        #args = [];

        constructor( pTarget, pMethod, ...pArgs )
        {
            this.#target = isNonNullObject( pTarget ) || isClass( pTarget ) ? pTarget : $scope();
            this.#method = isFunction( pMethod ) ? pMethod : function() {};
            this.#args.push( ...(asArray( pArgs || [] )) );

            if ( isFunction( this.#target?.clone ) )
            {
                this.#target = this.#target.clone();
            }

            this.#args = this.#args.map( e => isFunction( e?.clone ) ? e.clone() : e );
        }

        get target()
        {
            let object = isNonNullObject( this.#target ) || isClass( this.#target ) ? this.#target : $scope();
            if ( isFunction( object?.clone ) )
            {
                return object.clone();
            }
            return object || this.#target || $scope();
        }

        get method()
        {
            return isFunction( this.#method ) ? this.#method : function() {};
        }

        get args()
        {
            return asArray( this.#args || [] ).map( e => isFunction( e?.clone ) ? e.clone() : e );
        }

        toString()
        {
            let className = attempt( () => getClassName( this.target ) );
            let objectName = attempt( () => asString( asString( this.target?.name || this.target?.id || asString( this.target, true ) ) || "<entry>", true ) );
            let methodName = attempt( () => asString( asString( this.method?.name || this.method, true ) || asString( this.method, true ) || "anonymous", true ) );
            let argStrings = [objectName, ...asArray( this.args || [] ).map( e => attempt( () => asString( e ) ) )];

            return `${className}.${methodName} (${argStrings.join( _comma )})`;
        }

        [Symbol.toPrimitive]( pHint )
        {
            return attempt( () => this.toString() ) || "CallTrace";
        }

        async replay()
        {
            if ( isFunction( this.method ) )
            {
                return asyncAttempt( async() => this.method.call( this.target, ...this.args ) );
            }
        }
    }

    class CallStack extends AsyncBoundedStack
    {
        constructor( pLimit, ...pArgs )
        {
            super( pLimit, ...pArgs );
        }

        forEach( pCallback )
        {
            let arr = [...(asArray( this || [] ) || [])];
            arr = arr.reverse();
            arr.forEach( pCallback );
        }

        toString()
        {
            let s = _mt;

            this.forEach( ( e ) => s += isNull( e ) ? _mt : asString( e.toString(), true ) + "\n" );

            return asString( s );
        }

        [Symbol.toPrimitive]( pHint )
        {
            return attempt( () => this.toString() ) || "CallStack";
        }

        async addCall( pCallTrace, pMethod, ...pArgs )
        {
            if ( pCallTrace instanceof CallTrace )
            {
                this.push( pCallTrace );
            }
            else
            {
                const callTrace = new CallTrace( pCallTrace, pMethod, ...pArgs );
                this.push( callTrace );
            }
            return this;
        }
    }

    let mod =
        {
            dependencies,
            classes:
                {
                    ModuleEvent,
                    StatefulListener,
                    LogLevel,
                    LogRecord,
                    LogFormatter,
                    LogFilter,
                    Logger,
                    AsyncLogger,
                    BufferedLogger,
                    ConsoleLogger,
                    SimpleLogger,
                    SimpleAsynchronousLogger,
                    SourcedSimpleLogger,
                    AsynchronousSimpleLogger: SimpleAsynchronousLogger,
                    NullLogger
                },
            DEFAULT_TEMPLATE,
            DEFAULT_ERROR_TEMPLATE,
            DEFAULT_LOG_FORMATTER_OPTIONS,
            DEFAULT_LOGGER_OPTIONS,
            SIMPLE_LOGGER_LEVELS,
            SIMPLE_LOGGER_DEFAULT_LEVEL,
            DEFAULT_SIMPLE_LOGGER_OPTIONS,
            VERBOSE_SIMPLE_LOGGER_OPTIONS,
            ILogger,
            LogLevel,
            LogRecord,
            LogFormatter,
            LogFilter,
            Logger,
            AsyncLogger,
            BufferedLogger,
            ConsoleLogger,
            resolveError,
            resolveSource,
            resolveFormatter,
            resolveFilter,
            SimpleLoggerOptions,
            SimpleLogger,
            SimpleAsynchronousLogger,
            SourcedSimpleLogger,
            AsynchronousSimpleLogger: SimpleAsynchronousLogger,
            NullLogger,
            NULL_LOGGER,
            SIMPLE_LOGGER,
            SIMPLE_ASYNC_LOGGER,
            dbg,
            CallTrace,
            CallStack
        };

    // makes the properties of mod available as properties and methods of the modulePrototype
    mod = toolBocksModule.extend( mod );

    // Exports this module
    return mod.expose( mod, INTERNAL_NAME, (_ud !== typeof module ? module : mod) ) || mod;

}());
