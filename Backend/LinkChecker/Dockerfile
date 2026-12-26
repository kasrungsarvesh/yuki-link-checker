FROM eclipse-temurin:17-jdk AS build
WORKDIR /workspace

COPY gradle/ gradle/
COPY gradlew gradlew.bat build.gradle settings.gradle ./
COPY src/ src/
RUN chmod +x gradlew && ./gradlew --no-daemon clean bootJar

FROM eclipse-temurin:17-jre
WORKDIR /app
RUN groupadd --system app && useradd --system --gid app --home-dir /app --shell /usr/sbin/nologin app
COPY --from=build /workspace/build/libs/LinkChecker-0.0.1-SNAPSHOT.jar /app/app.jar
USER app
EXPOSE 8080
ENV SERVER_PORT=8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
