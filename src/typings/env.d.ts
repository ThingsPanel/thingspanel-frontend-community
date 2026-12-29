/**
 * Namespace Env
 *
 * It is used to declare the type of the import.meta object
 */
declare namespace Env {
  /** The router history mode */
  type RouterHistoryMode = 'hash' | 'history' | 'memory'

  /** Interface for import. Meta */
  interface ImportMeta extends ImportMetaEnv {
    readonly VITE_RESOURCE_PACKAGES_ENABLED?: 'Y' | 'N'
    /** Explicit API origin for local development. */
    readonly VITE_METADATA_CONNECTOR_URL?: string
    /** The base url of the application */
    readonly VITE_BASE_URL: string
    /** Public Horizon portal base URL. */
    readonly VITE_MARKET_URL?: string
    /** Development-only smart gateway UI. Requires the same-origin edge API. */
    readonly VITE_EDGE_ENABLED?: string
    /** Review-only Netatmo native Connect; requires separately reviewed same-origin API. */
    readonly VITE_NETATMO_NATIVE_CONNECT?: 'Y' | 'N'
    /** The title of the application */
    readonly VITE_APP_TITLE: string
    /** The description of the application */
    readonly VITE_APP_DESC: string
    /** The router history mode */
    readonly VITE_ROUTER_HISTORY_MODE?: RouterHistoryMode
    /** The prefix of the iconify icon */
    readonly VITE_ICON_PREFIX: 'icon'
    /**
     * The prefix of the local icon
     *
     * This prefix is start with the icon prefix
     */
    readonly VITE_ICON_LOCAL_PREFIX: 'local-icon'
    /**
     * Whether to enable the http proxy
     *
     * Only valid in the development environment
     */
    readonly VITE_HTTP_PROXY?: CommonType.YesOrNo
    readonly VITE_REVIEW_RELEASE_TAG?: string
    /** Optional development business API URL, including its /api/v1 prefix. */
    readonly VITE_METADATA_CONNECTOR_URL?: string
    /** Explicit origin, or "business" to use the configured business gateway origin. */
    readonly VITE_NOTIFICATION_DEV_PROXY_TARGET?: string
    readonly VITE_NORTHBOUND_DEV_PROXY_TARGET?: string
    /** Optional origin for the development-only automation owner proxy. */
    readonly VITE_AUTOMATION_NATIVE_URL?: string
    /** Explicit development origin for the single native authentication owner. */
    readonly VITE_AUTH_DEV_PROXY_TARGET?: string
    /** The back service env */
    readonly VITE_SERVICE_ENV?: App.Service.EnvType
    /**
     * The auth route mode
     *
     * - Static: the auth routes is generated in front-end
     * - Dynamic: the auth routes is generated in back-end
     */
    readonly VITE_AUTH_ROUTE_MODE: 'static' | 'dynamic'
    /**
     * The home route key
     *
     * It only has effect when the auth route mode is static, if the route mode is dynamic, the home route key is
     * defined in the back-end
     */
    readonly VITE_ROUTE_HOME: import('@elegant-router/types').LastLevelRouteKey
    /**
     * Default menu icon if menu icon is not set
     *
     * Iconify icon name
     */
    readonly VITE_MENU_ICON: string
    /** Whether to build with sourcemap */
    readonly VITE_SOURCE_MAP?: CommonType.YesOrNo
    /**
     * Iconify api provider url
     *
     * If the project is deployed in intranet, you can set the api provider url to the local iconify server
     *
     * @link https://docs.iconify.design/api/providers.html
     */
    readonly VITE_ICONIFY_URL?: string
    /** Auto login username for development environment */
    readonly VITE_AUTO_LOGIN_USERNAME?: string
    /** Auto login password for development environment */
    readonly VITE_AUTO_LOGIN_PASSWORD?: string
    /**
     * Development-only automation origin, or "business" for the configured gateway.
     * Standalone origins strip `/automation-core`; business mode preserves it.
     */
    readonly VITE_AUTOMATION_DEV_PROXY_TARGET?: string
    /**
     * Absolute base URL of the automation engine. Unset means "same origin,
     * `/automation-core`", which is what the development proxy and the
     * production reverse proxy both serve.
     */
    readonly VITE_AUTOMATION_API_BASE_URL?: string
    readonly globEager: <T = any>(globPattern: string) => Record<string, T>
  }
}
