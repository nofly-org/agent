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
  gitIdentity,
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
    'Package.swift': 'swiftpm', 'Package.resolved': 'swiftpm', 'CMakeLists.txt': 'cpp', 'vcpkg.json': 'cpp', 'conanfile.txt': 'cpp',
    'conanfile.py': 'cpp', '.gitmodules': 'cpp',
  };
  for (const [base, eco] of Object.entries(map)) assert.equal(polyglotEcosystemOf(base), eco, base);
  for (const base of ['go.sum', 'Cargo.lock', 'Gemfile.lock', 'composer.lock', 'pubspec.lock', 'settings.gradle', 'App.csproj.user', 'pom.xml.bak', 'Podfile.lock', 'Manifest.lock', 'Package.swift.bak', 'CMakeCache.txt', 'vcpkg-configuration.json', 'conan.lock']) {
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
  put(root, 'mac/Package.swift', 'let package = Package(name: "M", dependencies: [.package(url: "https://github.com/MacPaw/OpenAI.git", from: "0.4.0"), .package(url: "https://github.com/modelcontextprotocol/swift-sdk.git", from: "0.9.0")])\n');
  put(root, 'mac/Package.resolved', JSON.stringify({ pins: [{ identity: 'openai', location: 'https://github.com/MacPaw/OpenAI.git', state: { version: '0.4.1' } }], version: 2 }));
  put(root, 'mac/.build/checkouts/OpenAI/Package.swift', 'let package = Package(name: "O", dependencies: [.package(url: "https://github.com/mattt/ollama-swift", from: "1.0.0")])\n');
  put(root, 'edge/CMakeLists.txt', 'find_package(Torch REQUIRED)\nfind_package(OpenCV REQUIRED)\n');
  put(root, 'edge/build/_deps/llama-src/CMakeLists.txt', 'find_package(ggml REQUIRED)\n');
  const walk = walkWorkspace([root]);
  assert.equal(walk.polyglot.length, 11);

  const deps = discoverAiDependencies([root], walk);
  const ids = deps.map((a) => a.identifier).sort();
  assert.deepEqual(ids, [
    'dep:cargo:async-openai', 'dep:cocoapods:FirebaseAI', 'dep:composer:mcp/sdk', 'dep:cpp:torch', 'dep:go:github.com/anthropics/anthropic-sdk-go', 'dep:go:github.com/modelcontextprotocol/go-sdk',
    'dep:maven:dev.langchain4j:langchain4j', 'dep:nuget:OpenAI', 'dep:rubygems:anthropic', 'dep:swiftpm:github.com/macpaw/openai',
    'dep:swiftpm:github.com/modelcontextprotocol/swift-sdk',
  ]);
  assert.deepEqual(deps.find((a) => a.identifier === 'dep:swiftpm:github.com/macpaw/openai').metadata.specs.sort(), ['0.4.1', 'from 0.4.0']);
  const maven = deps.find((a) => a.metadata.ecosystem === 'maven');
  assert.deepEqual(maven.metadata.specs, ['1.8.0']);
  assert.equal(maven.type, 'AI_LIBRARY');

  const engines = discoverVectorStores([root], walk).map((a) => [a.metadata.engine, a.metadata.hosted]).sort();
  assert.deepEqual(engines, [['chroma', true], ['lancedb', false], ['milvus', true], ['qdrant', true]]);

  const clients = discoverMcpClients([root], walk).map((a) => a.identifier).sort();
  assert.deepEqual(clients, ['mcp-client:composer:mcp/sdk', 'mcp-client:go:github.com/modelcontextprotocol/go-sdk', 'mcp-client:swiftpm:github.com/modelcontextprotocol/swift-sdk']);
});

test('Package.swift and Package.resolved: Swift packages are named by repository, with their requirement', () => {
  const manifest = [
    '// swift-tools-version:5.9',
    'import PackageDescription',
    'let package = Package(',
    '  name: "Chat",',
    '  dependencies: [',
    '    .package(url: "https://github.com/MacPaw/OpenAI.git", from: "0.4.0"),',
    '    // .package(url: "https://github.com/jamesrochabrun/SwiftAnthropic", from: "1.0.0"),',
    '    /* .package(url: "https://github.com/mattt/ollama-swift", from: "1.0.0"), */',
    '    .package(url: "https://github.com/apple/swift-argument-parser", .upToNextMinor(from: "1.3.0")),',
    '    .package(url: "git@github.com:ml-explore/mlx-swift-examples.git", branch: "main"),',
    '    .package(url: "https://github.com/argmaxinc/WhisperKit.git", exact: "0.9.4"),',
    '    .package(url: "https://github.com/modelcontextprotocol/swift-sdk.git", "0.7.0"..<"0.9.0"),',
    '    .package(url: "https://github.com/huggingface/swift-transformers", revision: "0f9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e"),',
    '    .package(path: "../LocalKit"),',
    '  ],',
    '  targets: [.target(name: "Chat", dependencies: [.product(name: "OpenAI", package: "OpenAI")])]',
    ')',
  ].join('\n');
  assert.deepEqual(names('Package.swift', manifest), [
    'github.com/macpaw/openai', 'github.com/apple/swift-argument-parser', 'github.com/ml-explore/mlx-swift-examples',
    'github.com/argmaxinc/whisperkit', 'github.com/modelcontextprotocol/swift-sdk', 'github.com/huggingface/swift-transformers',
  ]);
  assert.equal(specOf('Package.swift', manifest, 'github.com/macpaw/openai'), 'from 0.4.0');
  assert.equal(specOf('Package.swift', manifest, 'github.com/apple/swift-argument-parser'), 'minor from 1.3.0');
  assert.equal(specOf('Package.swift', manifest, 'github.com/argmaxinc/whisperkit'), '0.9.4');
  assert.equal(specOf('Package.swift', manifest, 'github.com/modelcontextprotocol/swift-sdk'), '0.7.0..<0.9.0');
  assert.equal(specOf('Package.swift', manifest, 'github.com/ml-explore/mlx-swift-examples'), 'branch main');
  assert.equal(specOf('Package.swift', manifest, 'github.com/huggingface/swift-transformers'), 'revision 0f9e8d7c6b5a');
  for (const n of ['github.com/macpaw/openai', 'github.com/argmaxinc/whisperkit', 'github.com/ml-explore/mlx-swift-examples', 'github.com/huggingface/swift-transformers']) assert.ok(isPolyglotAi('swiftpm', n), n);
  assert.equal(isPolyglotAi('swiftpm', 'github.com/apple/swift-argument-parser'), false);
  assert.ok(isPolyglotMcpClient('swiftpm', 'github.com/modelcontextprotocol/swift-sdk'));

  const v2 = JSON.stringify({ pins: [
    { identity: 'openai', kind: 'remoteSourceControl', location: 'https://github.com/MacPaw/OpenAI.git', state: { revision: '8c3d1f0a4b7e9d2c6a5f3e1b0d9c8a7f6e5d4c3b', version: '0.4.1' } },
    { identity: 'swift-transformers', kind: 'remoteSourceControl', location: 'https://github.com/huggingface/swift-transformers', state: { revision: '0f9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e', branch: 'main' } },
    { identity: 'acme.tokens', kind: 'registry', location: '', state: { version: '1.0.0' } },
  ], version: 2 });
  assert.deepEqual(declaredPackages('Package.resolved', v2), [
    { name: 'github.com/macpaw/openai', spec: '0.4.1' }, { name: 'github.com/huggingface/swift-transformers', spec: 'branch main' }, { name: 'acme.tokens', spec: '1.0.0' },
  ]);
  const v1 = JSON.stringify({ object: { pins: [{ package: 'WhisperKit', repositoryURL: 'https://github.com/argmaxinc/WhisperKit', state: { version: '0.9.4' } }] }, version: 1 });
  assert.deepEqual(declaredPackages('Package.resolved', v1), [{ name: 'github.com/argmaxinc/whisperkit', spec: '0.9.4' }]);
  assert.deepEqual(declaredPackages('Package.resolved', 'not json'), []);
  for (const near of ['github.com/macpaw/openai-fork', 'github.com/someone/openai', 'github.com/firebase/firebase-ios-sdk']) assert.equal(isPolyglotAi('swiftpm', near), false, near);
});

const pbxRemote = (id, name, url, req) => [
  `\t\t${id} /* XCRemoteSwiftPackageReference "${name}" */ = {`,
  '\t\t\tisa = XCRemoteSwiftPackageReference;',
  `\t\t\trepositoryURL = "${url}";`,
  '\t\t\trequirement = {',
  ...Object.entries(req).map(([k, v]) => `\t\t\t\t${k} = ${v};`),
  '\t\t\t};',
  '\t\t};',
];
const pbxProject = (remotes, filler = []) => [
  '// !$*UTF8*$!',
  '{',
  '\tarchiveVersion = 1;',
  '\tobjects = {',
  '/* Begin PBXBuildFile section */',
  '\t\tA1B2C3D4E5F6071829304A01 /* OpenAI in Frameworks */ = {isa = PBXBuildFile; productRef = A1B2C3D4E5F6071829304A10 /* OpenAI */; };',
  ...filler,
  '/* End PBXBuildFile section */',
  '/* Begin XCLocalSwiftPackageReference section */',
  '\t\tA1B2C3D4E5F6071829304A20 /* XCLocalSwiftPackageReference "../LocalKit" */ = {',
  '\t\t\tisa = XCLocalSwiftPackageReference;',
  '\t\t\trelativePath = ../LocalKit;',
  '\t\t};',
  '/* End XCLocalSwiftPackageReference section */',
  '/* Begin XCRemoteSwiftPackageReference section */',
  ...remotes.flat(),
  '/* End XCRemoteSwiftPackageReference section */',
  '/* Begin XCSwiftPackageProductDependency section */',
  '\t\tA1B2C3D4E5F6071829304A10 /* OpenAI */ = {',
  '\t\t\tisa = XCSwiftPackageProductDependency;',
  '\t\t\tpackage = A1B2C3D4E5F6071829304A30 /* XCRemoteSwiftPackageReference "OpenAI" */;',
  '\t\t\tproductName = OpenAI;',
  '\t\t};',
  '/* End XCSwiftPackageProductDependency section */',
  '\t};',
  '\trootObject = A1B2C3D4E5F6071829304AFF /* Project object */;',
  '}',
  '',
].join('\n');

test('project.pbxproj: the Swift packages an Xcode project adds are read with their requirement, local packages and other objects are not', () => {
  const project = pbxProject([
    pbxRemote('A1B2C3D4E5F6071829304A30', 'OpenAI', 'https://github.com/MacPaw/OpenAI', { kind: 'upToNextMajorVersion', minimumVersion: '0.4.0' }),
    pbxRemote('A1B2C3D4E5F6071829304A31', 'WhisperKit', 'https://github.com/argmaxinc/WhisperKit.git', { kind: 'exactVersion', version: '0.9.4' }),
    pbxRemote('A1B2C3D4E5F6071829304A32', 'swift-sdk', 'https://github.com/modelcontextprotocol/swift-sdk', { kind: 'versionRange', minimumVersion: '0.7.0', maximumVersion: '0.9.0' }),
    pbxRemote('A1B2C3D4E5F6071829304A33', 'swift-transformers', 'https://github.com/huggingface/swift-transformers', { kind: 'branch', branch: 'main' }),
    pbxRemote('A1B2C3D4E5F6071829304A34', 'mlx-swift', 'git@github.com:ml-explore/mlx-swift.git', { kind: 'revision', revision: '4e7a9c1d2b8f6e3a5c0d9b7f1e2a8c6d4b3f5a90' }),
    pbxRemote('A1B2C3D4E5F6071829304A35', 'swift-argument-parser', 'https://github.com/apple/swift-argument-parser', { kind: 'upToNextMinorVersion', minimumVersion: '1.3.0' }),
    pbxRemote('A1B2C3D4E5F6071829304A36', 'OpenAI', 'https://github.com/MacPaw/OpenAI.git', { kind: 'upToNextMajorVersion', minimumVersion: '0.4.0' }),
  ]);
  assert.equal(polyglotEcosystemOf('project.pbxproj'), 'swiftpm');
  assert.equal(polyglotEcosystemOf('project.pbxproj.orig'), null);
  assert.deepEqual(names('project.pbxproj', project), [
    'github.com/macpaw/openai', 'github.com/argmaxinc/whisperkit', 'github.com/modelcontextprotocol/swift-sdk',
    'github.com/huggingface/swift-transformers', 'github.com/ml-explore/mlx-swift', 'github.com/apple/swift-argument-parser',
  ]);
  assert.equal(specOf('project.pbxproj', project, 'github.com/macpaw/openai'), 'from 0.4.0');
  assert.equal(specOf('project.pbxproj', project, 'github.com/argmaxinc/whisperkit'), '0.9.4');
  assert.equal(specOf('project.pbxproj', project, 'github.com/modelcontextprotocol/swift-sdk'), '0.7.0..<0.9.0');
  assert.equal(specOf('project.pbxproj', project, 'github.com/huggingface/swift-transformers'), 'branch main');
  assert.equal(specOf('project.pbxproj', project, 'github.com/ml-explore/mlx-swift'), 'revision 4e7a9c1d2b8f');
  assert.equal(specOf('project.pbxproj', project, 'github.com/apple/swift-argument-parser'), 'minor from 1.3.0');
  assert.deepEqual(declaredPackages('project.pbxproj', pbxProject([])), []);
  const mentioned = pbxProject([]).replace('productName = OpenAI;', 'productName = OpenAI; comments = "XCRemoteSwiftPackageReference repositoryURL = https://github.com/MacPaw/OpenAI";');
  assert.deepEqual(declaredPackages('project.pbxproj', mentioned), []);
  const unknownKind = pbxProject([pbxRemote('A1B2C3D4E5F6071829304A37', 'OpenAI', 'https://github.com/MacPaw/OpenAI', { kind: 'somethingNew', minimumVersion: '1.0.0' })]);
  assert.deepEqual(declaredPackages('project.pbxproj', unknownKind), [{ name: 'github.com/macpaw/openai', spec: null }]);
});

test('a large Xcode project is read from its end, where Xcode writes its package references', () => {
  const root = tmp();
  const filler = Array.from({ length: 9000 }, (_, i) => `\t\t${(0xa000000 + i).toString(16).toUpperCase().padStart(24, '0')} /* File${i}.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${(0xb000000 + i).toString(16).toUpperCase().padStart(24, '0')} /* File${i}.swift */; };`);
  const big = pbxProject([pbxRemote('A1B2C3D4E5F6071829304A30', 'OpenAI', 'https://github.com/MacPaw/OpenAI', { kind: 'upToNextMajorVersion', minimumVersion: '0.4.0' })], filler);
  assert.ok(big.length > 600_000, `the project is ${big.length} bytes`);
  put(root, 'ios/Chat.xcodeproj/project.pbxproj', big);
  put(root, 'ios/Chat.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved', JSON.stringify({ pins: [{ identity: 'openai', kind: 'remoteSourceControl', location: 'https://github.com/MacPaw/OpenAI', state: { version: '0.4.2' } }], version: 2 }));
  put(root, 'ios/DerivedData/Chat/SourcePackages/checkouts/OpenAI/Package.swift', 'let package = Package(name: "O", dependencies: [.package(url: "https://github.com/mattt/ollama-swift", from: "1.0.0")])\n');
  const walk = walkWorkspace([root]);
  assert.equal(walk.polyglot.length, 2);
  const deps = discoverAiDependencies([root], walk);
  assert.deepEqual(deps.map((a) => a.identifier), ['dep:swiftpm:github.com/macpaw/openai']);
  assert.deepEqual(deps[0].metadata.specs.sort(), ['0.4.2', 'from 0.4.0']);
});

test('C and C++ manifests: CMake, vcpkg, Conan and submodules name AI runtimes, other libraries do not', () => {
  const cmake = [
    'cmake_minimum_required(VERSION 3.20)',
    'find_package(Torch 2.1 REQUIRED)',
    'find_package(OpenCV REQUIRED)',
    'find_package(onnxruntime 1.18.1 EXACT CONFIG)',
    '# find_package(OpenVINO REQUIRED)',
    '#[[ find_package(ncnn) ]]',
    'include(FetchContent)',
    'FetchContent_Declare(',
    '  llama',
    '  GIT_REPOSITORY https://github.com/ggml-org/llama.cpp.git',
    '  GIT_TAG        b4567',
    ')',
    'FetchContent_Declare(json URL https://github.com/nlohmann/json/releases/download/v3.11.3/json.tar.xz)',
    'CPMAddPackage("gh:ggerganov/whisper.cpp@1.7.1")',
    'CPMAddPackage(NAME fmt GITHUB_REPOSITORY fmtlib/fmt GIT_TAG 10.2.1)',
    'ExternalProject_Add(mlc GIT_REPOSITORY https://github.com/mlc-ai/mlc-llm GIT_TAG 3f2a9c1d7e4b)',
  ].join('\n');
  assert.deepEqual(declaredPackages('CMakeLists.txt', cmake), [
    { name: 'torch', spec: '>= 2.1' }, { name: 'opencv', spec: null }, { name: 'onnxruntime', spec: '1.18.1' },
    { name: 'github.com/ggml-org/llama.cpp', spec: 'b4567' }, { name: 'github.com/nlohmann/json', spec: null },
    { name: 'github.com/mlc-ai/mlc-llm', spec: '3f2a9c1d7e4b' }, { name: 'github.com/ggerganov/whisper.cpp', spec: '1.7.1' }, { name: 'github.com/fmtlib/fmt', spec: '10.2.1' },
  ]);
  const vcpkg = JSON.stringify({ name: 'app', dependencies: ['fmt', { name: 'onnxruntime', 'version>=': '1.17.0' }, 'openvino'], overrides: [{ name: 'openvino', version: '2024.4.0' }] });
  assert.deepEqual(declaredPackages('vcpkg.json', vcpkg), [{ name: 'fmt', spec: null }, { name: 'onnxruntime', spec: '>= 1.17.0' }, { name: 'openvino', spec: '2024.4.0' }]);
  assert.deepEqual(declaredPackages('vcpkg.json', '{'), []);
  const conanTxt = '[requires]\nncnn/20240410\nzlib/1.3.1 # compression\nonnxruntime/[>=1.17 <2]\n\n[tool_requires]\ncmake/3.29.0\n\n[generators]\nCMakeDeps\n';
  assert.deepEqual(declaredPackages('conanfile.txt', conanTxt), [{ name: 'ncnn', spec: '20240410' }, { name: 'zlib', spec: '1.3.1' }, { name: 'onnxruntime', spec: '>=1.17 <2' }]);
  const conanPy = 'from conan import ConanFile\nclass App(ConanFile):\n    requires = "onnxruntime/1.18.1", "boost/1.85.0"\n    def requirements(self):\n        self.requires("openvino/2024.4.0@acme/stable")\n        self.tool_requires("cmake/3.29.0")\n        # self.requires("ncnn/20240410")\n';
  assert.deepEqual(declaredPackages('conanfile.py', conanPy), [{ name: 'onnxruntime', spec: '1.18.1' }, { name: 'boost', spec: '1.85.0' }, { name: 'openvino', spec: '2024.4.0' }]);
  const modules = '[submodule "third_party/llama.cpp"]\n\tpath = third_party/llama.cpp\n\turl = https://github.com/ggerganov/llama.cpp\n[submodule "fmt"]\n\turl = git@github.com:fmtlib/fmt.git\n[submodule "local"]\n\turl = ../shared\n';
  assert.deepEqual(names('.gitmodules', modules), ['github.com/ggerganov/llama.cpp', 'github.com/fmtlib/fmt']);
  for (const n of ['torch', 'onnxruntime', 'openvino', 'ncnn', 'llama', 'ggml', 'whisper', 'github.com/ggml-org/llama.cpp', 'github.com/ggerganov/whisper.cpp', 'github.com/mlc-ai/mlc-llm', 'github.com/pytorch/pytorch']) assert.ok(isPolyglotAi('cpp', n), n);
  for (const n of ['opencv', 'boost', 'zlib', 'fmt', 'github.com/fmtlib/fmt', 'github.com/nlohmann/json', 'torchvision', 'llamas', 'onnx', 'tensorflow', 'github.com/ggml-org/llama.cpp-extras']) assert.equal(isPolyglotAi('cpp', n), false, n);
});

test('a repository URL is named host/owner/repo however it is written', () => {
  const same = ['https://github.com/MacPaw/OpenAI.git', 'https://github.com/MacPaw/OpenAI', 'git@github.com:MacPaw/OpenAI.git', 'ssh://git@github.com/macpaw/openai', 'github.com/macpaw/openai/', 'https://github.com/MacPaw/OpenAI/archive/refs/tags/0.4.1.tar.gz'];
  for (const u of same) assert.equal(gitIdentity(u), 'github.com/macpaw/openai', u);
  assert.equal(gitIdentity('https://gitlab.example.com/group/sub/project.git'), 'gitlab.example.com/group/sub/project');
  for (const u of ['../local', 'https://example.com', '', null, 'file:///tmp/repo']) assert.equal(gitIdentity(u), null, String(u));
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
