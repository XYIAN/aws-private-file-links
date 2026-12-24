import { App } from 'aws-cdk-lib';
import { z } from 'zod';
import { FileLinksStack } from './file-links-stack.ts';

const { TOKEN_ISSUER, TOKEN_AUDIENCE } = z
  .object({ TOKEN_ISSUER: z.url(), TOKEN_AUDIENCE: z.string().min(1) })
  .parse(process.env);

const app = new App({ outdir: 'cdk.out' });

new FileLinksStack(app, 'PrivateFileLinks', {
  tokenIssuer: TOKEN_ISSUER,
  tokenAudience: TOKEN_AUDIENCE,
});

app.synth();
