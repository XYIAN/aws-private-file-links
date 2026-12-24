import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from 'vitest';
import { FileLinksStack } from '../../infra/file-links-stack.ts';

interface Statement {
  Effect: string;
  Action: string | string[];
  Resource: unknown;
}

describe('FileLinksStack', () => {
  let template: Template;

  beforeAll(() => {
    const withoutBundling = { 'aws:cdk:bundling-stacks': [] };
    const stack = new FileLinksStack(new App({ context: withoutBundling }), 'FileLinks', {
      tokenIssuer: 'https://login.example.com/',
      tokenAudience: 'file-links',
    });
    template = Template.fromStack(stack);
  }, 60_000);

  it('blocks every kind of public access to the bucket', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
  });

  it('encrypts files and refuses requests without TLS', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [
          { ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } },
        ],
      },
    });
    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: [
          Match.objectLike({
            Effect: 'Deny',
            Action: 's3:*',
            Condition: { Bool: { 'aws:SecureTransport': 'false' } },
          }),
        ],
      },
    });
  });

  it('keeps the files when the stack is deleted', () => {
    template.hasResource('AWS::S3::Bucket', { DeletionPolicy: 'Retain' });
  });

  it('gives the function exactly the S3 access it needs', () => {
    const [bucketId = ''] = Object.keys(template.findResources('AWS::S3::Bucket'));
    const bucketArn = { 'Fn::GetAtt': [bucketId, 'Arn'] };
    const policies = Object.values(template.findResources('AWS::IAM::Policy')) as {
      Properties: { PolicyDocument: { Statement: Statement[] } };
    }[];

    expect(policies.flatMap(({ Properties }) => Properties.PolicyDocument.Statement)).toEqual([
      {
        Effect: 'Allow',
        Action: ['s3:GetObject', 's3:PutObject'],
        Resource: { 'Fn::Join': ['', [bucketArn, '/files/*']] },
      },
      { Effect: 'Allow', Action: 's3:ListBucket', Resource: bucketArn },
    ]);
  });

  it('gives the function no other access than writing its log', () => {
    const roles = Object.values(template.findResources('AWS::IAM::Role'));
    const logging = ':iam::aws:policy/service-role/AWSLambdaBasicExecutionRole';
    expect(roles).toHaveLength(1);
    expect(roles).toMatchObject([
      {
        Properties: {
          ManagedPolicyArns: [{ 'Fn::Join': ['', ['arn:', { Ref: 'AWS::Partition' }, logging]] }],
        },
      },
    ]);
    template.hasResourceProperties('AWS::IAM::Role', { Policies: Match.absent() });
  });

  it('tells the function which bucket to use', () => {
    const [bucketId] = Object.keys(template.findResources('AWS::S3::Bucket'));
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: { BUCKET_NAME: { Ref: bucketId } } },
    });
  });

  it('asks for a token with the right scope on every route', () => {
    const routes = Object.values(template.findResources('AWS::ApiGatewayV2::Route')) as {
      Properties: { RouteKey: string; AuthorizationType: string; AuthorizationScopes: string[] };
    }[];
    expect(
      routes
        .map(({ Properties }) => Properties)
        .map((route) => [route.RouteKey, route.AuthorizationType, route.AuthorizationScopes])
        .sort(),
    ).toEqual([
      ['GET /files/{id}/link', 'JWT', ['files:read']],
      ['POST /files', 'JWT', ['files:write']],
    ]);
    template.hasResourceProperties('AWS::ApiGatewayV2::Authorizer', {
      AuthorizerType: 'JWT',
      JwtConfiguration: { Issuer: 'https://login.example.com/', Audience: ['file-links'] },
    });
  });
});
