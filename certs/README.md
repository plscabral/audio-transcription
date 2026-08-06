# Certificados extras

Qualquer arquivo `.crt` colocado aqui é instalado como autoridade confiável
dentro dos containers, no início do build.

Isto existe para quem trabalha atrás de um proxy que inspeciona TLS. Esse tipo de
proxy reassina o tráfego HTTPS com a própria autoridade; o sistema operacional
costuma confiar nela, mas os containers têm o próprio conjunto de raízes e não —
o que faz `bun install` falhar com `UNABLE_TO_VERIFY_LEAF_SIGNATURE`.

Para exportar o CA do keychain do macOS:

```bash
security find-certificate -a -p -c "<nome do CA>" /Library/Keychains/System.keychain \
  > certs/proxy-root-ca.crt
```

Os `.crt` daqui são ignorados pelo git — são específicos da sua rede. Se você não
estiver atrás de um proxy assim, deixe a pasta vazia: o build funciona igual.
