FROM dxflrs/garage:v2.0.0 AS garage
FROM alpine:3.24
COPY --from=garage /garage /garage
COPY init.sh /init.sh
ENTRYPOINT ["/bin/sh", "/init.sh"]
