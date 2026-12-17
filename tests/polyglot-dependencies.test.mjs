import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverAiDependencies } from '../src/inventory/discovery/ai-dependencies.mjs';
import { discoverMcpClients } from '../src/inventory/discovery/mcp-clients.mjs';
import {
  POLYGLOT_AI,
  POLYGLOT_MCP_CLIENT,
  POLYGLOT_VECTOR,
  declaredPackages,
  isPolyglotAi,
  isPolyglotMcpClient,
  polyglotEcosystemOf,
} from '../src/inventory/discovery/polyglot-dependencies.mjs';
import { discoverVectorStores } from '../src/inventory/discovery/vector-stores.mjs';
import { walkWorkspace } from '../src/inventory/discovery/workspace.mjs';

const REGISTRY = JSON.parse(fs.readFileSync(new URL('./data/polyglot-ai-registry.json', import.meta.url), 'utf8'));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-polyglot-'));
const put = (root, rel, body) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  return file;
};
const names = (base, text) => declaredPackages(base, text).map((d) => d.name);
const specOf = (base, text, name) => declaredPackages(base, text).find((d) => d.name === name)?.spec;

test('every package the catalogue names was found on its own registry', () => {
  for (const [eco, cat] of Object.entries(POLYGLOT_AI)) {
    const found = new Set(REGISTRY.found[eco]);
    const families = new Set([...(cat.family ?? []), ...(cat.prefix ?? [])]);
    const listed = [...cat.exact, ...Object.keys(POLYGLOT_VECTOR[eco] ?? {}), ...(POLYGLOT_MCP_CLIENT[eco] ?? []).filter((n) => !n.endsWith(':') && !families.has(n))];
    const unchecked = listed.filter((n) => !found.has(n));
    assert.deepEqual(unchecked, [], `${eco}: not in the registry snapshot`);
    for (const f of families) {
      const example = REGISTRY.examples[eco]?.[f];
      assert.ok(example, `${eco}: the family ${f} has no published example`);
      assert.ok(isPolyglotAi(eco, example), `${eco}: the example ${example} is not read as AI`);
    }
  }
  assert.ok(Object.values(REGISTRY.found).flat().length >= 200);
});

test('manifest names map to their ecosystems, and other files do not', () => {
  const map = {
    'go.mod': 'go', 'Cargo.toml': 'cargo', 'pom.xml': 'maven', 'build.gradle': 'maven', 'build.gradle.kts': 'maven',
    'libs.versions.toml': 'maven', Gemfile: 'rubygems', 'gems.rb': 'rubygems', 'composer.json': 'composer',
    'pubspec.yaml': 'pub', 'App.csproj': 'nuget', 'Lib.fsproj': 'nuget', 'packages.config': 'nuget', Podfile: 'cocoapods',
  };
  for (const [base, eco] of Object.entries(map)) assert.equal(polyglotEcosystemOf(base), eco, base);
  for (const base of ['go.sum', 'Cargo.lock', 'Gemfile.lock', 'composer.lock', 'pubspec.lock', 'settings.gradle', 'App.csproj.user', 'pom.xml.bak', 'Podfile.lock', 'Manifest.lock']) {
    assert.equal(polyglotEcosystemOf(base), null, base);
  }
});

test('go.mod: direct requirements are read, indirect ones and replace blocks are not', () => {
  const text = `module example.com/app

go 1.23

require github.com/anthropics/anthropic-sdk-go v1.19.0

require (
\tgithub.com/openai/openai-go/v3 v3.6.1
\tgithub.com/tmc/langchaingo v0.1.13 // pinned
\tgithub.com/mark3labs/mcp-go v0.43.0
\tgithub.com/sashabaranov/go-openai v1.41.2 // indirect
\tgithub.com/spf13/cobra v1.9.1
)

replace (
\tgithub.com/ollama/ollama => ../ollama v0.0.0
)
// require github.com/cloudwego/eino v0.5.0
`;
  assert.deepEqual(names('go.mod', text), [
    'github.com/anthropics/anthropic-sdk-go', 'github.com/openai/openai-go/v3', 'github.com/tmc/langchaingo', 'github.com/mark3labs/mcp-go', 'github.com/spf13/cobra',
  ]);
  assert.equal(specOf('go.mod', text, 'github.com/openai/openai-go/v3'), 'v3.6.1');
  const ai = declaredPackages('go.mod', text).filter((d) => isPolyglotAi('go', d.name)).map((d) => d.name);
  assert.deepEqual(ai, ['github.com/anthropics/anthropic-sdk-go', 'github.com/openai/openai-go/v3', 'github.com/tmc/langchaingo', 'github.com/mark3labs/mcp-go']);
  for (const quiet of ['github.com/openai/openai-go-tools', 'github.com/sashabaranov/go-openai-mock', 'github.com/aws/aws-sdk-go-v2/service/s3', 'github.com/azure/azure-sdk-for-go/sdk/storage/azblob', 'github.com/spf13/cobra']) {
    assert.equal(isPolyglotAi('go', quiet), false, quiet);
  }
  assert.ok(isPolyglotAi('go', 'github.com/Azure/azure-sdk-for-go/sdk/ai/azopenai'));
  assert.ok(isPolyglotAi('go', 'github.com/aws/aws-sdk-go-v2/service/bedrockagentruntime'));
});

test('Cargo.toml: every dependency table is read, a renamed crate by its real name, other tables are not', () => {
  const text = `[package]
name = "app"
version = "0.1.0"

[dependencies]
async-openai = "0.30"
tokio = { version = "1", features = ["full"] }
ai = { package = "rig-core", version = "0.21" }
serde = "1"

[dev-dependencies]
candle-core = "0.9"

[target.'cfg(unix)'.dependencies]
llama_cpp = { version = "0.3" }

[dependencies.ort]
version = "2.0.0-rc.10"

[workspace.dependencies]
rmcp = { workspace = true }

[features]
openai = []
anthropic = ["dep:serde"]
`;
  assert.deepEqual(names('Cargo.toml', text).sort(), ['async-openai', 'candle-core', 'llama_cpp', 'ort', 'rig-core', 'rmcp', 'serde', 'tokio']);
  assert.equal(specOf('Cargo.toml', text, 'ort'), '2.0.0-rc.10');
  const ai = declaredPackages('Cargo.toml', text).filter((d) => isPolyglotAi('cargo', d.name)).map((d) => d.name).sort();
  assert.deepEqual(ai, ['async-openai', 'candle-core', 'llama_cpp', 'ort', 'rig-core', 'rmcp']);
  for (const quiet of ['openai-types', 'candlelight', 'burnt', 'tokio', 'serde_json', 'llm-tools']) assert.equal(isPolyglotAi('cargo', quiet), false, quiet);
});

test('pom.xml: dependencies resolve their version property, and management, plugin and excluded entries are not read', () => {
  const text = `<project>
  <properties><spring-ai.version>1.1.0</spring-ai.version></properties>
  <dependencyManagement><dependencies><dependency>
    <groupId>dev.langchain4j</groupId><artifactId>langchain4j-bom</artifactId><version>1.8.0</version>
  </dependency></dependencies></dependencyManagement>
  <dependencies>
    <dependency>
      <groupId>org.springframework.ai</groupId>
      <artifactId>spring-ai-starter-model-openai</artifactId>
      <version>\${spring-ai.version}</version>
      <exclusions><exclusion><groupId>com.openai</groupId><artifactId>openai-java</artifactId></exclusion></exclusions>
    </dependency>
    <dependency><groupId>com.anthropic</groupId><artifactId>anthropic-java</artifactId><version>2.9.0</version></dependency>
    <!-- <dependency><groupId>io.modelcontextprotocol.sdk</groupId><artifactId>mcp</artifactId></dependency> -->
    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId></dependency>
  </dependencies>
  <build><plugins><plugin><artifactId>x</artifactId><dependencies><dependency>
    <groupId>ai.djl</groupId><artifactId>api</artifactId></dependency></dependencies></plugin></plugins></build>
</project>`;
  assert.deepEqual(names('pom.xml', text), ['org.springframework.ai:spring-ai-starter-model-openai', 'com.anthropic:anthropic-java', 'org.springframework.boot:spring-boot-starter-web']);
  assert.equal(specOf('pom.xml', text, 'org.springframework.ai:spring-ai-starter-model-openai'), '1.1.0');
  for (const quiet of ['org.springframework:spring-core', 'dev.langchain4jx:core', 'org.springframework.aix:thing', 'com.anthropic:other', 'software.amazon.awssdk:s3']) {
    assert.equal(isPolyglotAi('maven', quiet), false, quiet);
  }
  assert.ok(isPolyglotAi('maven', 'ai.djl.pytorch:pytorch-engine'));
});

test('Gradle and version catalogs: every configuration and notation is read, comments and repositories are not', () => {
  const groovy = `plugins { id 'java' }
repositories { maven { url "https://repo.spring.io/milestone" } }
dependencies {
    implementation 'dev.langchain4j:langchain4j-open-ai:1.8.0'
    implementation platform("org.springframework.ai:spring-ai-bom:\${springAiVersion}")
    api group: 'com.google.genai', name: 'google-genai', version: '1.24.0'
    testImplementation "org.junit.jupiter:junit-jupiter:5.11.0"
    // implementation 'com.openai:openai-java:4.0.0'
    /* implementation 'com.anthropic:anthropic-java:2.0.0' */
    implementation libs.koog.agents
}`;
  assert.deepEqual(names('build.gradle', groovy), ['dev.langchain4j:langchain4j-open-ai', 'org.springframework.ai:spring-ai-bom', 'com.google.genai:google-genai', 'org.junit.jupiter:junit-jupiter']);
  assert.equal(specOf('build.gradle', groovy, 'org.springframework.ai:spring-ai-bom'), null);
  const kts = `dependencies {
    implementation("com.openai:openai-java:4.6.0")
    "implementation"("ai.koog:koog-agents:0.5.1")
    jvmMainImplementation("io.modelcontextprotocol.sdk:mcp:0.15.0")
}`;
  assert.deepEqual(names('build.gradle.kts', kts), ['com.openai:openai-java', 'ai.koog:koog-agents', 'io.modelcontextprotocol.sdk:mcp']);
  const catalog = `[versions]
langchain4j = "1.8.0"
[libraries]
lc4j = { module = "dev.langchain4j:langchain4j", version.ref = "langchain4j" }
koog = { group = "ai.koog", name = "koog-agents", version = "0.5.1" }
genai = "com.google.genai:google-genai:1.24.0"
guava = "com.google.guava:guava:33.0.0-jre"
[plugins]
kotlin = { id = "org.jetbrains.kotlin.jvm", version = "2.2.0" }`;
  assert.deepEqual(names('libs.versions.toml', catalog), ['dev.langchain4j:langchain4j', 'ai.koog:koog-agents', 'com.google.genai:google-genai', 'com.google.guava:guava']);
  assert.equal(specOf('libs.versions.toml', catalog, 'dev.langchain4j:langchain4j'), '1.8.0');
});

test('.NET projects: package references in either form are read, comments and updates are not', () => {
  const csproj = `<Project Sdk="Microsoft.NET.Sdk">
  <ItemGroup>
    <PackageReference Include="Microsoft.SemanticKernel" Version="1.66.0" />
    <PackageReference Include="ModelContextProtocol">
      <Version>0.4.0-preview.3</Version>
    </PackageReference>
    <PackageReference Include="Anthropic" Version="12.0.0" />
    <PackageReference Include="Serilog" Version="4.0.0" />
    <!-- <PackageReference Include="OpenAI" Version="2.5.0" /> -->
    <PackageReference Update="Azure.AI.OpenAI" Version="2.1.0" />
  </ItemGroup>
</Project>`;
  assert.deepEqual(names('App.csproj', csproj), ['Microsoft.SemanticKernel', 'ModelContextProtocol', 'Anthropic', 'Serilog']);
  assert.equal(specOf('App.csproj', csproj, 'ModelContextProtocol'), '0.4.0-preview.3');
  const config = `<?xml version="1.0"?><packages><package id="Betalgo.OpenAI" version="8.7.2" targetFramework="net48" /><package id="Newtonsoft.Json" version="13.0.3" /></packages>`;
  assert.deepEqual(names('packages.config', config), ['Betalgo.OpenAI', 'Newtonsoft.Json']);
  for (const quiet of ['OpenAI.Extensions', 'Microsoft.MLNet', 'Microsoft.Extensions.AIx', 'ModelContextProtocolX', 'Microsoft.Agents.Builder', 'Serilog', 'Newtonsoft.Json']) {
    assert.equal(isPolyglotAi('nuget', quiet), false, quiet);
  }
  for (const loud of ['Microsoft.Extensions.AI.OpenAI', 'Microsoft.ML.OnnxRuntimeGenAI', 'AWSSDK.BedrockRuntime', 'LLamaSharp.Backend.Cuda12', 'TorchSharp-cpu']) {
    assert.ok(isPolyglotAi('nuget', loud), loud);
  }
});

test('Gemfile, composer.json and pubspec.yaml: declared packages are read, near names and other sections are not', () => {
  const gemfile = `source "https://rubygems.org"
gem "rails", "~> 8.0"
gem 'ruby_llm', '~> 1.8', require: false
group :development do
  gem "omniai-openai"
end
# gem "anthropic"
gem "mcp", github: "modelcontextprotocol/ruby-sdk"`;
  assert.deepEqual(names('Gemfile', gemfile), ['rails', 'ruby_llm', 'omniai-openai', 'mcp']);
  assert.equal(specOf('Gemfile', gemfile, 'ruby_llm'), '~> 1.8');
  for (const quiet of ['rails', 'omniaix', 'ruby_llms', 'openai-utils', 'mcpx']) assert.equal(isPolyglotAi('rubygems', quiet), false, quiet);

  const composer = JSON.stringify({ require: { php: '^8.3', 'ext-json': '*', 'openai-php/laravel': '^0.17', 'laravel/prompts': '^0.3' }, 'require-dev': { 'symfony/ai-agent': '^0.1' } });
  assert.deepEqual(names('composer.json', composer), ['openai-php/laravel', 'laravel/prompts', 'symfony/ai-agent']);
  for (const quiet of ['laravel/prompts', 'laravel/framework', 'symfony/airtable', 'openai-phpx/client']) assert.equal(isPolyglotAi('composer', quiet), false, quiet);

  const pubspec = `name: app
environment:
  sdk: ^3.5.0
dependencies:
  flutter:
    sdk: flutter
  langchain_openai: ^0.7.6
  firebase_ai: 3.4.0
  http: any
dev_dependencies:
  mcp_dart: ^1.0.0
dependency_overrides:
  google_generative_ai: 0.4.7
flutter:
  uses-material-design: true`;
  assert.deepEqual(names('pubspec.yaml', pubspec), ['flutter', 'langchain_openai', 'firebase_ai', 'http', 'mcp_dart']);
  assert.equal(specOf('pubspec.yaml', pubspec, 'http'), null);
  for (const quiet of ['langchainx', 'http', 'flutter', 'firebase_auth']) assert.equal(isPolyglotAi('pub', quiet), false, quiet);
});

test('Podfile: pods are read once by their root name with their requirement, comments and other lines are not', () => {
  const podfile = [
    "platform :ios, '16.0'",
    "source 'https://cdn.cocoapods.org/'",
    "target 'App' do",
    '  use_frameworks!',
    "  pod 'FirebaseAI', '12.13.0'",
    "  pod 'TensorFlowLiteSwift', '~> 2.17.0', :subspecs => ['Metal']",
    "  pod 'GoogleMLKit/FaceDetection', '7.0.0'",
    "  pod 'GoogleMLKit/TextRecognition', '7.0.0'",
    "  pod 'onnxruntime-objc'",
    "  pod 'LibTorch-Lite', :git => 'https://example.invalid/libtorch.git'",
    "  # pod 'OpenAISwift'",
    "  pod 'Alamofire' # pod 'ChatGPTSwift'",
    "  pod 'MediaPipeTasksGenAI', '= 0.10.24'",
    'end',
  ].join('\n');
  assert.deepEqual(names('Podfile', podfile), ['FirebaseAI', 'TensorFlowLiteSwift', 'GoogleMLKit', 'onnxruntime-objc', 'LibTorch-Lite', 'Alamofire', 'MediaPipeTasksGenAI']);
  assert.equal(specOf('Podfile', podfile, 'FirebaseAI'), '12.13.0');
  assert.equal(specOf('Podfile', podfile, 'TensorFlowLiteSwift'), '~> 2.17.0');
  assert.equal(specOf('Podfile', podfile, 'LibTorch-Lite'), null);
  assert.equal(specOf('Podfile', podfile, 'MediaPipeTasksGenAI'), '= 0.10.24');
  for (const pod of ['FirebaseAI', 'FirebaseVertexAI', 'TensorFlowLiteSwift', 'TensorFlowLiteTaskVision', 'GoogleMLKit', 'onnxruntime-objc', 'onnxruntime-training-c', 'LibTorch-Lite', 'MediaPipeTasksGenAI', 'OpenAISwift', 'ChatGPTSwift']) {
    assert.ok(isPolyglotAi('cocoapods', pod), pod);
  }
  for (const pod of ['Alamofire', 'Firebase', 'FirebaseAuth', 'FirebaseAnalytics', 'GoogleMLKitten', 'onnx', 'TensorFlow', 'LibTorchExtras', 'MediaPipe', 'OpenAIClone2', 'MLKitchen']) {
    assert.equal(isPolyglotAi('cocoapods', pod), false, pod);
  }
});

test('a workspace walk reports AI libraries, vector stores and MCP clients from every new ecosystem', () => {
  const root = tmp();
  put(root, 'svc/go.mod', 'module x\n\nrequire (\n\tgithub.com/anthropics/anthropic-sdk-go v1.19.0\n\tgithub.com/modelcontextprotocol/go-sdk v1.1.0\n\tgithub.com/qdrant/go-client v1.15.2\n)\n');
  put(root, 'rs/Cargo.toml', '[dependencies]\nasync-openai = "0.30"\nlancedb = "0.22"\n');
  put(root, 'jvm/pom.xml', '<project><dependencies><dependency><groupId>dev.langchain4j</groupId><artifactId>langchain4j</artifactId><version>1.8.0</version></dependency><dependency><groupId>io.milvus</groupId><artifactId>milvus-sdk-java</artifactId></dependency></dependencies></project>');
  put(root, 'net/Api.csproj', '<Project><ItemGroup><PackageReference Include="OpenAI" Version="2.5.0" /><PackageReference Include="Qdrant.Client" Version="1.15.1" /></ItemGroup></Project>');
  put(root, 'rb/Gemfile', 'gem "anthropic", "1.15.0"\ngem "neighbor"\n');
  put(root, 'php/composer.json', JSON.stringify({ require: { 'mcp/sdk': '^0.1' } }));
  put(root, 'app/pubspec.yaml', 'name: a\ndependencies:\n  chromadb: ^0.3.0\n');
  put(root, 'svc/vendor/github.com/x/go.mod', 'module y\nrequire github.com/sashabaranov/go-openai v1.41.2\n');
  put(root, 'ios/Podfile', "target 'App' do\n  pod 'FirebaseAI', '12.13.0'\n  pod 'Alamofire'\nend\n");
  put(root, 'ios/Pods/Local/Podfile', "pod 'OpenAISwift'\n");
  const walk = walkWorkspace([root]);
  assert.equal(walk.polyglot.length, 8);

  const deps = discoverAiDependencies([root], walk);
  const ids = deps.map((a) => a.identifier).sort();
  assert.deepEqual(ids, [
    'dep:cargo:async-openai', 'dep:cocoapods:FirebaseAI', 'dep:composer:mcp/sdk', 'dep:go:github.com/anthropics/anthropic-sdk-go', 'dep:go:github.com/modelcontextprotocol/go-sdk',
    'dep:maven:dev.langchain4j:langchain4j', 'dep:nuget:OpenAI', 'dep:rubygems:anthropic',
  ]);
  const maven = deps.find((a) => a.metadata.ecosystem === 'maven');
  assert.deepEqual(maven.metadata.specs, ['1.8.0']);
  assert.equal(maven.type, 'AI_LIBRARY');

  const engines = discoverVectorStores([root], walk).map((a) => [a.metadata.engine, a.metadata.hosted]).sort();
  assert.deepEqual(engines, [['chroma', true], ['lancedb', false], ['milvus', true], ['qdrant', true]]);

  const clients = discoverMcpClients([root], walk).map((a) => a.identifier).sort();
  assert.deepEqual(clients, ['mcp-client:composer:mcp/sdk', 'mcp-client:go:github.com/modelcontextprotocol/go-sdk']);
});

test('package caches in the home folder are not read as projects', () => {
  const home = tmp();
  put(home, '.pub-cache/hosted/pub.dev/langchain-0.7.0/pubspec.yaml', 'name: langchain\ndependencies:\n  langchain_core: ^0.3.0\n');
  put(home, '.gem/ruby/3.3.0/gems/ruby_llm-1.8.0/Gemfile', 'gem "ruby_llm"\n');
  put(home, 'code/app/.dart_tool/x/pubspec.yaml', 'name: x\ndependencies:\n  firebase_ai: 3.0.0\n');
  put(home, 'code/app/pubspec.yaml', 'name: app\ndependencies:\n  firebase_ai: 3.4.0\n');
  const walk = walkWorkspace([home], { home });
  assert.deepEqual(walk.polyglot.map((f) => path.relative(home, f.file)), [path.join('code', 'app', 'pubspec.yaml')]);
});

test('MCP client SDKs are told apart from server-only and unrelated packages', () => {
  for (const [eco, name] of [['go', 'github.com/mark3labs/mcp-go'], ['cargo', 'rmcp'], ['maven', 'io.modelcontextprotocol.sdk:mcp-core'], ['nuget', 'ModelContextProtocol.Core'], ['rubygems', 'ruby_llm-mcp'], ['composer', 'php-mcp/client'], ['pub', 'dart_mcp']]) {
    assert.ok(isPolyglotMcpClient(eco, name), `${eco}:${name}`);
  }
  for (const [eco, name] of [['composer', 'php-mcp/server'], ['composer', 'laravel/mcp'], ['rubygems', 'fast-mcp'], ['nuget', 'ModelContextProtocolX'], ['go', 'github.com/mark3labs/mcp-go-extra'], ['maven', 'io.modelcontextprotocol:other']]) {
    assert.equal(isPolyglotMcpClient(eco, name), false, `${eco}:${name}`);
  }
});
