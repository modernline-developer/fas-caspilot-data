// Node cannot resolve this repo's extensionless TypeScript imports. Registered before onboarding-dry-run.mjs.
import { register } from 'node:module';

const source = `export async function resolve(specifier, context, next) {
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\\.(c|m)?[jt]sx?$/.test(specifier)) {
    return next(specifier + '.ts', context);
  }
  return next(specifier, context);
}
`;
register(`data:text/javascript,${encodeURIComponent(source)}`);
