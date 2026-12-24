import { join } from 'node:path';
import { CfnOutput, Duration, RemovalPolicy, Stack } from 'aws-cdk-lib';
import { HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';

export interface FileLinksStackProps {
  tokenIssuer: string;
  tokenAudience: string;
}

export class FileLinksStack extends Stack {
  constructor(scope: Construct, id: string, { tokenIssuer, tokenAudience }: FileLinksStackProps) {
    super(scope, id);

    const bucket = new Bucket(this, 'Files', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const service = new NodejsFunction(this, 'Service', {
      entry: join(import.meta.dirname, '../src/lambda.ts'),
      runtime: Runtime.NODEJS_24_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      environment: { BUCKET_NAME: bucket.bucketName },
      timeout: Duration.seconds(10),
      bundling: {
        format: OutputFormat.CJS,
        minify: true,
        target: 'node24',
        // Ship the SDK version the tests ran with, not the one in the Lambda runtime.
        externalModules: [],
      },
    });
    service.addToRolePolicy(
      new PolicyStatement({
        actions: ['s3:GetObject', 's3:PutObject'],
        resources: [bucket.arnForObjects('files/*')],
      }),
    );
    // Without this S3 answers 403 instead of 404 for a missing file.
    service.addToRolePolicy(
      new PolicyStatement({ actions: ['s3:ListBucket'], resources: [bucket.bucketArn] }),
    );

    const api = new HttpApi(this, 'Api', {
      defaultAuthorizer: new HttpJwtAuthorizer('Users', tokenIssuer, {
        jwtAudience: [tokenAudience],
      }),
    });
    const integration = new HttpLambdaIntegration('ServiceIntegration', service);
    api.addRoutes({
      path: '/files',
      methods: [HttpMethod.POST],
      integration,
      authorizationScopes: ['files:write'],
    });
    api.addRoutes({
      path: '/files/{id}/link',
      methods: [HttpMethod.GET],
      integration,
      authorizationScopes: ['files:read'],
    });

    new CfnOutput(this, 'ApiUrl', { value: api.apiEndpoint });
  }
}
