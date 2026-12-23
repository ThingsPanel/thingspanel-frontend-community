export function notificationCatalog(tx: (zh: string, en: string) => string) {
  const repo = 'https://github.com/ThingsPanel/'
  return [
    {
      id: 'thingspanel.aliyunvoice',
      repo: 'https://r.thingspanel.cn/marketplace/plugins/notification/aliyunvoice',
      summary: tx(
        '使用阿里云语音通知向手机号播报文本或模板内容。',
        'Call phone numbers with Alibaba Cloud voice text or templates.'
      ),
      steps: [
        tx(
          '安装插件并授权租户，配置访问密钥、地域和语音模板。',
          'Install, grant tenant access and configure credentials, region and TTS template.'
        ),
        tx(
          '先用 simulate 模拟。公共和专属模式会实际外呼，专属模式需填写主叫号码。',
          'Test with simulate. Public and dedicated modes make real calls. Dedicated mode requires a caller number.'
        ),
        tx(
          '在通知策略选择语音、手机号及文本或模板内容，先试发再发布并绑定告警。',
          'Choose voice, phone recipients and text or template content. Test before publishing and binding alarms.'
        )
      ]
    },
    {
      id: 'thingspanel.aliyunsms',
      repo: repo + 'thingspanel-notification-aliyun-sms',
      summary: tx(
        '通过阿里云国内短信服务向手机号发送审核通过的模板短信。短信按服务商规则计费。',
        'Send approved domestic SMS templates via Alibaba Cloud. Provider charges apply.'
      ),
      steps: [
        tx(
          '在阿里云申请短信签名和模板，为访问密钥授权 dysms:SendSms 和 dysms:QuerySendDetails。',
          'Obtain approved signatures, templates and credentials with dysms:SendSms and dysms:QuerySendDetails permissions.'
        ),
        tx(
          '授权租户，配置地域、访问密钥、签名和允许使用的模板代码。校验并启用渠道。',
          'Grant tenant access. Enter the region, credentials, signature and approved template codes. Validate and enable the channel.'
        ),
        tx(
          '在通知策略中选择手机号和模板代码，映射模板变量。发布后绑定告警规则，在发送记录中查看回执。',
          'Select a phone number and template code, map variables and publish the policy. Bind an alarm rule and check delivery receipts in notification records.'
        )
      ]
    },
    {
      id: 'thingspanel.dingtalk',
      repo: repo + 'thingspanel-notification-dingtalk',
      summary: tx('向钉钉群机器人绑定的群发送文本消息。', 'Send text to the group linked to a DingTalk bot.'),
      steps: [
        tx(
          '在钉钉群添加自定义机器人，启用加签，保存 Webhook 地址和密钥。',
          'Create a custom bot with signing enabled and save its webhook and secret.'
        ),
        tx(
          '授权租户，填写机器人地址与加签密钥，校验并启用渠道。',
          'Grant tenant access, enter the webhook and secret, validate and enable the channel.'
        ),
        tx(
          '在通知策略中选择机器人并设置文本。接收群由该机器人确定。',
          'Select the bot and enter the message in a policy. The bot determines the destination group.'
        )
      ]
    },
    {
      id: 'thingspanel.wecom',
      repo: 'https://r.thingspanel.cn/marketplace/plugins/notification/wecom',
      summary: tx(
        '闭源通知插件，向企业微信群机器人绑定的群发送文本消息。',
        'Closed-source notification plugin sending text to a WeCom bot group.'
      ),
      steps: [
        tx('创建企业微信群机器人并复制 Webhook 地址。', 'Create a WeCom group bot and copy its webhook.'),
        tx(
          '新建账号默认使用模拟模式；正式使用请新建账号，关闭模拟模式并填写 Webhook。',
          'New accounts default to simulation; create a new account, turn off simulation and enter its webhook for live delivery.'
        ),
        tx('接收群由机器人 Webhook 确定，范围仅限文本消息。', 'The webhook selects the group; text messages only.')
      ]
    },
    {
      id: 'thingspanel.smtp',
      repo: repo + 'thingspanel-notification-smtp',
      summary: tx('通过 SMTP 向一个或多个邮箱发送通知。', 'Send email notifications via SMTP.'),
      steps: [
        tx(
          '配置发件服务器、端口、发件地址和凭据，校验并启用渠道。',
          'Enter the mail server, port, sender and credentials. Validate and enable the channel.'
        ),
        tx(
          '在通知策略中选择邮件渠道、收件人和邮件内容，发布并绑定告警。',
          'Select email recipients and content in a policy, publish and bind it to an alarm.'
        )
      ]
    },
    {
      id: 'thingspanel.unipush',
      repo: repo + 'thingspanel-backend-community/tree/main/notification-adapters/unipush',
      summary: tx('使用 UniPush 向移动应用推送告警。', 'Push alarm notifications to mobile apps using UniPush.'),
      steps: [
        tx(
          '配置应用标识及 UniPush 凭据，校验并启用渠道。',
          'Enter the application ID and UniPush credentials. Validate and enable the channel.'
        ),
        tx(
          '选择已有应用绑定的成员，发布推送策略并关联告警规则。',
          'Select members linked to the app, publish a policy and bind an alarm rule.'
        )
      ]
    },
    {
      id: 'thingspanel.legacywebhook',
      repo: repo + 'thingspanel-notification-legacy-webhook',
      summary: tx('将通知发送至业务系统的 Webhook 接口。', 'Send notifications to a webhook in another service.'),
      steps: [
        tx('配置允许访问的 HTTPS 来源并启用渠道。', 'Configure permitted HTTPS origins and enable the channel.'),
        tx(
          '在通知策略中填写允许范围内的目标地址，发布并绑定业务规则。',
          'Enter a permitted target URL in a policy, publish and bind the policy to a rule.'
        )
      ]
    }
  ]
}
